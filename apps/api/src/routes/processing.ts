import {stockRoutes} from './stock.js';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import {randomUUID} from 'node:crypto';
import {connection as sql} from '@forgecut/backend/db';
import {exportDownloadUrl} from '@forgecut/backend/storage';
import {z} from 'zod';
export function processingRoutes(app:FastifyInstance,user:(r:FastifyRequest)=>string|null){
  app.addHook('preHandler',async(req,reply)=>{
    const owner=user(req);if(!owner)return reply.code(401).send({error:'Sign in required'});
    const {id}=req.params as {id:string};
    if(!z.string().uuid().safeParse(id).success)return reply.code(400).send({error:'Invalid ID'});
    const table=req.routeOptions.url?.startsWith('/api/assets/')?'assets':'projects';
    const rows=await sql`select id from ${sql(table)} where id=${id} and owner_id=${owner}`;
    if(!rows.length)return reply.code(404).send({error:'Not found'});
  });
  stockRoutes(app,user);
  app.get<{Params:{id:string}}>('/api/assets/:id/transcript',async req=>{
    const id=req.params.id,[state]=await sql`select status,stage,pct from media_indexes where asset_id=${id}`;
    const parts=await sql`select segment,payload from index_segments where asset_id=${id} order by segment`;
    const silences:{startMs:number;endMs:number}[]=[];
    for(const p of parts)for(const span of p.payload.silences){const last=silences.at(-1);if(last&&span.startMs===last.endMs)last.endMs=span.endMs;else silences.push({...span});}
    return {...(state??{status:'pending',stage:'Awaiting index',pct:0}),segments:parts.map(p=>({segment:p.segment,language:p.payload.language})),words:parts.flatMap(p=>p.payload.words),silences:silences.filter(s=>s.endMs-s.startMs>=700)};
  });
  app.get<{Params:{id:string}}>('/api/assets/:id/scenes',async req=>{
    const id=req.params.id,parts=await sql`select payload from index_segments where asset_id=${id} order by segment`;
    const [a]=await sql`select duration_ms from assets where id=${id}`;
    const starts=[...new Set<number>([0,...parts.flatMap(p=>p.payload.cuts)])].sort((a,b)=>a-b);
    return starts.map((startMs,i)=>({startMs,endMs:starts[i+1]??a.duration_ms}));
  });
  app.post<{Params:{id:string}}>('/api/assets/:id/index',async(req,reply)=>{
    const id=req.params.id;const rows=await sql`insert into media_indexes(asset_id) select id from assets where id=${id} and status='indexed' on conflict(asset_id) do update set status='queued',stage='Queued',pct=0 where media_indexes.status='failed' returning asset_id`;
    return reply.code(rows.length?202:409).send({status:rows.length?'queued':'unavailable'});
  });
  app.post<{Params:{id:string}}>('/api/projects/:id/export',async(req,reply)=>{
    const body=z.object({timelineVersionId:z.string().uuid(),resolution:z.literal('1080p')}).safeParse(req.body);
    if(!body.success)return reply.code(400).send({error:'Choose a saved version and 1080p'});
    const id=randomUUID(),p=req.params.id;
    const rows=await sql`insert into media_exports(id,project_id,version_id,snapshot) select ${id},project_id,id,timeline from timeline_versions where id=${body.data.timelineVersionId} and project_id=${p} and (timeline->>'durationMs')::numeric>0 returning id`;
    if(!rows.length)return reply.code(400).send({error:'Save a non-empty timeline before exporting'});
    return reply.code(202).send({exportId:id});
  });
  app.get<{Params:{id:string}}>('/api/projects/:id/exports',async req=>{
    const rows=await sql`select id,status,stage,pct,version_id,object_key,created_at from media_exports where project_id=${req.params.id} order by created_at desc`;
    return Promise.all(rows.map(async({object_key,...row})=>({...row,expiresAt:row.status==='done'?Date.now()+86400000:null,downloadUrl:row.status==='done'&&object_key?await exportDownloadUrl(object_key):null})));
  });
  app.post<{Params:{id:string;exportId:string}}>('/api/projects/:id/exports/:exportId/retry',async(req,reply)=>{
    const rows=await sql`update media_exports set stage='Queued',status='queued',pct=0 where project_id=${req.params.id} and id::text=${req.params.exportId} and status='failed' returning id`;
    return reply.code(rows.length?202:409).send({status:rows.length?'queued':'unavailable'});
  });
}
