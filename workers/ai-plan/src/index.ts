import {Queue,Worker} from 'bullmq';
import {connection as sql} from '@forgecut/backend/db';
import {plannerMedia} from '@forgecut/backend/planner-media';
import {redisConnection,progressChannel} from '@forgecut/backend/queue';
import {generatePlan,geminiRequest,type PlannerContext} from './planner.js';
export const queueName='ai-plan';
const connection=redisConnection(),publisher=redisConnection();
const queue=new Queue(queueName,{connection});
const worker=new Worker(queueName,async job=>{
  const [run]=await sql`update ai_runs set status='running',stage='Reading transcript and planning edits' where id=${job.data.id} and status in ('queued','running') returning *`;
  if(!run)return;
  async function notify(){await publisher.publish(progressChannel,JSON.stringify({type:'ai-plan',projectId:run.project_id,aiRunId:run.id}));}
  try{
    await notify();
    const context:PlannerContext={timeline:run.snapshot,...await plannerMedia(sql,run.project_id)};
    const request=geminiRequest(context,run.prompt,run.style_ref??undefined);
    const plan=await generatePlan(context,run.id,request,async()=>{
      const rows=await sql`update ai_runs set attempts=attempts+1 where id=${run.id} and status='running' and attempts<3 returning attempts`;
      return rows.length>0;
    });
    await sql`update ai_runs set plan=${JSON.stringify(plan)}::jsonb,status='proposed',stage='Ready for review' where id=${run.id} and status='running'`;
  }catch{
    await sql`update ai_runs set status='failed',stage='Could not plan this edit. Check planner configuration, project media and transcript availability. No changes applied.' where id=${run.id} and status='running'`;
  }
  await notify();
},{connection,concurrency:1});
worker.on('error',()=>console.error('AI planner queue error'));
let dispatching=false;
async function dispatch(){
  if(dispatching)return;dispatching=true;
  try{
    const runs=await sql`select id from ai_runs where status in ('queued','running')`;
    for(const run of runs)await queue.add(queueName,{id:run.id},{jobId:'ai-plan-'+run.id,attempts:1,removeOnComplete:true,removeOnFail:true});
  }catch{console.error('AI planner dispatch unavailable');}finally{dispatching=false;}
}
const timer=setInterval(()=>void dispatch(),3000);await dispatch();
async function close(){clearInterval(timer);await worker.close();await queue.close();connection.disconnect();publisher.disconnect();await sql.end();}
process.once('SIGTERM',()=>void close());process.once('SIGINT',()=>void close());

