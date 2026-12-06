import type {FastifyInstance,FastifyRequest} from 'fastify';
import {randomUUID} from 'node:crypto';
import {connection as sql} from '@forgecut/backend/db';
import {versionDiff,type VersionCard,type TimelineOp} from '@forgecut/shared';
import {z} from 'zod';
export function historyRoutes(app:FastifyInstance,owner:(req:FastifyRequest)=>string|null){
  type Params={id:string;versionId:string};
  app.addHook('preHandler',async(req,reply)=>{
    if(!owner(req))return reply.code(401).send({error:'Sign in required'});
    const {id,versionId}=req.params as Params;
    if(!z.string().uuid().safeParse(id).success||(versionId&&!z.string().uuid().safeParse(versionId).success))return reply.code(400).send({error:'Invalid version or project ID'});
    if(!(await sql`select id from projects where id=${id} and owner_id=${owner(req)!}`).length)return reply.code(404).send({error:'Project not found'});
  });
  app.get<{Params:Params}>('/api/projects/:id/timeline/versions',async(req,reply)=>{
    const query=z.object({before:z.coerce.number().int().positive().optional()}).safeParse(req.query);
    if(!query.success)return reply.code(400).send({error:'Invalid version cursor'});
    const rows=await sql`select v.*,r.plan,r.accepted from timeline_versions v left join ai_runs r on r.id=v.ai_run_id and r.project_id=v.project_id
      where v.project_id=${req.params.id} and v.version_number<${query.data.before??2147483647} order by v.version_number desc limit 21`;
    const cards:VersionCard[]=rows.slice(0,20).map((r,i)=>({
      id:r.id,versionNumber:r.version_number,label:r.label,source:r.source,createdAt:new Date(r.created_at).toISOString(),createdBy:r.created_by,
      summary:versionDiff(rows[i+1]?.timeline,r.timeline,(r.accepted??[]).map((n:number)=>(r.plan.ops[n] as TimelineOp).type)),
      thumbnailAssetId:(r.timeline as import('@forgecut/shared').Timeline).tracks.find(t=>t.type==='video'&&t.visible&&t.clips.length)?.clips[0].assetId??null
    }));
    return {versions:cards,next:rows.length>20?cards.at(-1)!.versionNumber:null};
  });
  app.get<{Params:Params}>('/api/projects/:id/timeline/versions/:versionId',async(req,reply)=>{
    const [row]=await sql`select timeline from timeline_versions where project_id=${req.params.id} and id=${req.params.versionId}`;
    if(!row)return reply.code(404).send({error:'Version not found'});
    return {timeline:row.timeline};
  });
  app.post<{Params:Params}>('/api/projects/:id/timeline/revert',async(req,reply)=>{
    const body=z.object({versionId:z.string().uuid(),base:z.number().int().nonnegative()}).strict().safeParse(req.body);
    if(!body.success)return reply.code(400).send({error:'Invalid restore request'});
    const result=await sql.begin(async tx=>{
      await tx`select id from projects where id=${req.params.id} for update`;
      const [target]=await tx`select version_number,timeline from timeline_versions where project_id=${req.params.id} and id=${body.data.versionId}`;
      if(!target)return {status:404,data:{error:'Version not found'}};
      const [head]=await tx`select version_number,timeline from timeline_versions where project_id=${req.params.id} order by version_number desc limit 1`;
      if(head.timeline.version!==body.data.base)return {status:409,data:{error:'Timeline changed. Reopen the project before restoring.'}};
      const timeline={...target.timeline,version:head.timeline.version+1,updatedAt:new Date().toISOString()};
      const versionId=randomUUID();
      await tx`insert into timeline_versions(id,project_id,version_number,timeline,label,source,created_by)
        values(${versionId},${req.params.id},${head.version_number+1},${JSON.stringify(timeline)}::jsonb,${'Restored v'+target.version_number},'user',${owner(req)!})`;
      return {status:201,data:{versionId,timeline}};
    });
    return reply.code(result.status).send(result.data);
  });
}
