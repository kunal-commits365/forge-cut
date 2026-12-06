import { randomUUID } from 'node:crypto';
import type { FastifyInstance,FastifyRequest } from 'fastify';
import { and,eq,desc } from 'drizzle-orm';
import { z } from 'zod';
import { TimelineSchema } from '@forgecut/shared';
import { db } from '../db/client.js';
import { assets,projects,timelineVersions } from '../db/schema.js';

const saveSchema=z.object({timeline:TimelineSchema,base:z.number().int().optional(),checkpoint:z.boolean().optional(),label:z.string().trim().min(1).max(120).optional()});
export function timelineRoutes(app:FastifyInstance,owner:(req:FastifyRequest)=>string|null){
  for(const method of ['PUT','POST'] as const) app.route<{Params:{id:string}}>({method,url:method==='POST'?'/api/projects/:id/timeline/versions':'/api/projects/:id/timeline',bodyLimit:8*1024*1024,handler:async(req,reply)=>{
    const user=owner(req);
    if(!user)return reply.code(401).send({error:'Sign in to save'});
    const parsed=saveSchema.safeParse(req.body),id=req.params.id;
    if(!parsed.success||!z.string().uuid().safeParse(id).success)return reply.code(400).send({error:'Invalid timeline'});
    const {timeline}=parsed.data;const base=parsed.data.base??timeline.version,checkpoint=method==='POST'||parsed.data.checkpoint;
    return db.transaction(async tx=>{
      const [project]=await tx.select().from(projects).where(and(eq(projects.id,id),eq(projects.ownerId,user))).for('update');
      if(!project)return reply.code(404).send({error:'Project not found'});
      const [last]=await tx.select().from(timelineVersions).where(eq(timelineVersions.projectId,id)).orderBy(desc(timelineVersions.versionNumber)).limit(1);
      if(last.timeline.version!==base)return reply.code(409).send({error:'Another editor saved changes. Reopen the project before editing.'});
      const media=new Map((await tx.select().from(assets).where(eq(assets.projectId,id))).map(a=>[a.id,a]));
      if(timeline.id!==last.timeline.id||timeline.tracks.some(t=>t.clips.some(c=>c.assetId!==null&&(!media.has(c.assetId)||c.sourceEndMs>(media.get(c.assetId)?.durationMs??0)+1))))return reply.code(400).send({error:'Invalid source media'});
      const now=new Date(),snapshot={...timeline,version:base+1,updatedAt:now.toISOString()};
      const label=checkpoint?(parsed.data.label==='Draft'?'Saved timeline':parsed.data.label||'Saved timeline'):'Draft';
      const versionId=last.label==='Draft'?last.id:randomUUID();
      if(last.label==='Draft')await tx.update(timelineVersions).set({timeline:snapshot,label}).where(eq(timelineVersions.id,last.id));
      else await tx.insert(timelineVersions).values({id:versionId,projectId:id,versionNumber:last.versionNumber+1,timeline:snapshot,label,source:'user',createdBy:user});
      return {versionId,version:snapshot.version,updatedAt:snapshot.updatedAt};
    });
  }});
}
