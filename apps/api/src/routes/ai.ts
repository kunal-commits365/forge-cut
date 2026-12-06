import type {FastifyInstance,FastifyRequest} from 'fastify';
import {randomUUID} from 'node:crypto';
import {connection as sql} from '@forgecut/backend/db';
import {applyPlan,PlanOperationError, type PlannerRun} from '@forgecut/shared';
import {z} from 'zod';

export function aiRoutes(app:FastifyInstance,user:(r:FastifyRequest)=>string|null){
  app.addHook('preHandler',async(req,reply)=>{
    const owner=user(req);if(!owner)return reply.code(401).send({error:'Sign in required'});
    const {id}=req.params as {id:string};
    if(!z.string().uuid().safeParse(id).success)return reply.code(400).send({error:'Invalid project'});
    const rows=await sql`select id from projects where id=${id} and owner_id=${owner}`;
    if(!rows.length)return reply.code(404).send({error:'Project not found'});
  });
  app.post<{Params:{id:string}}>('/api/projects/:id/ai-edit',async(req,reply)=>{
    const body=z.object({prompt:z.string().trim().min(1).max(4000),styleRef:z.enum(['Hormozi','Minimal','Cinematic','Podcast']).optional(),baseVersion:z.number().int().nonnegative()}).strict().safeParse(req.body);
    if(!body.success)return reply.code(400).send({error:'Enter a prompt and save the timeline first'});
    return sql.begin(async tx=>{
      await tx`select id from projects where id=${req.params.id} for update`;
      const [last]=await tx`select timeline from timeline_versions where project_id=${req.params.id} order by version_number desc limit 1`;
      if(!last||last.timeline.version!==body.data.baseVersion)return reply.code(409).send({error:'Timeline changed. Save or reload before generating.'});
      if(!last.timeline.durationMs)return reply.code(400).send({error:'Add media before generating an edit'});
      const active=await tx`select id from ai_runs where project_id=${req.params.id} and status in ('queued','running')`;
      if(active.length)return reply.code(409).send({error:'An AI edit is already running'});
      const id=randomUUID();
      await tx`insert into ai_runs(id,project_id,owner_id,prompt,style_ref,base_version,snapshot) values(${id},${req.params.id},${user(req)!},${body.data.prompt},${body.data.styleRef??null},${body.data.baseVersion},${JSON.stringify(last.timeline)}::jsonb)`;
      return reply.code(202).send({aiRunId:id});
    });
  });
  app.get<{Params:{id:string}}>('/api/projects/:id/ai-edit',async req=>{
    const rows=await sql`select id,prompt,style_ref,status,stage,plan,base_version,applied_version_id from ai_runs where project_id=${req.params.id} order by created_at desc limit 20`;
    return rows.map(r=>({id:r.id,prompt:r.prompt,styleRef:r.style_ref??undefined,status:r.status,stage:r.stage,plan:r.plan,baseVersion:r.base_version,appliedVersionId:r.applied_version_id} satisfies PlannerRun));
  });
  app.post<{Params:{id:string;runId:string}}>('/api/projects/:id/ai-edit/:runId/apply',async(req,reply)=>{
    const body=z.object({acceptedOpIds:z.array(z.number().int().nonnegative()).max(100)}).strict().safeParse(req.body);
    if(!body.success||!z.string().uuid().safeParse(req.params.runId).success)return reply.code(400).send({error:'Invalid operation selection'});
    return sql.begin(async tx=>{
      await tx`select id from projects where id=${req.params.id} for update`;
      const [run]=await tx`select * from ai_runs where id=${req.params.runId} and project_id=${req.params.id} for update`;
      if(!run)return reply.code(404).send({error:'AI run not found'});
      // Repeated submissions return the already committed result without another version.
      if(run.applied_version_id){
        if(JSON.stringify([...body.data.acceptedOpIds].sort((a,b)=>a-b))!==JSON.stringify(run.accepted))return reply.code(409).send({error:'This run was already applied with a different selection'});
        const [v]=await tx`select timeline from timeline_versions where id=${run.applied_version_id}`;
        return {timeline:v.timeline,versionId:run.applied_version_id};
      }
      if(run.status!=='proposed')return reply.code(409).send({error:'This run is not ready for review'});
      const accepted=[...body.data.acceptedOpIds].sort((a,b)=>a-b);
      if(!accepted.length){await tx`update ai_runs set status='rejected',stage='Discarded',accepted='[]'::jsonb where id=${run.id}`;return {discarded:true};}
      const [last]=await tx`select timeline,version_number from timeline_versions where project_id=${req.params.id} order by version_number desc limit 1`;
      if(last.timeline.version!==run.base_version)return reply.code(409).send({error:'Timeline changed since this proposal. Generate a new edit.'});
      const media=await tx`select id,duration_ms from assets where project_id=${req.params.id}`;
      let timeline;
      try{timeline=applyPlan(last.timeline,run.plan,media.map(a=>({id:a.id,durationMs:a.duration_ms??0})),run.id,accepted);}
      catch(e){return reply.code(422).send({error:e instanceof Error?e.message:'Invalid edit',failingOp:e instanceof PlanOperationError?e.opIndex:undefined});}
      timeline={...timeline,version:run.base_version+1,updatedAt:new Date().toISOString()};
      const id=randomUUID();
      await tx`insert into timeline_versions(id,project_id,version_number,timeline,label,source,ai_run_id,created_by) values(${id},${req.params.id},${last.version_number+1},${JSON.stringify(timeline)}::jsonb,${'AI edit: '+run.prompt.slice(0,110)},'ai',${run.id},${user(req)!})`;
      await tx`update ai_runs set status=${accepted.length===run.plan.ops.length?'applied':'partially-applied'},stage='Applied',accepted=${JSON.stringify(accepted)}::jsonb,applied_version_id=${id} where id=${run.id}`;
      return {timeline,versionId:id};
    });
  });
}
