import {Queue,Worker} from 'bullmq';
import {connection as sql} from '@forgecut/backend/db';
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
    const media=await sql`select id,duration_ms from assets where project_id=${run.project_id}`;
    const parts=await sql`select s.asset_id,s.payload from index_segments s join assets a on a.id=s.asset_id where a.project_id=${run.project_id} order by s.asset_id,s.segment`;
    const context:PlannerContext={timeline:run.snapshot,assets:media.map(a=>({id:a.id,durationMs:a.duration_ms??0})),transcript:parts.map(p=>({assetId:p.asset_id,words:p.payload.words.map((w:{word:string;startMs:number;endMs:number})=>({word:w.word,startMs:w.startMs,endMs:w.endMs})),silences:p.payload.silences.map((s:{startMs:number;endMs:number})=>({startMs:s.startMs,endMs:s.endMs}))}))};
    const request=geminiRequest(context,run.prompt,run.style_ref??undefined);
    const plan=await generatePlan(context,run.id,request,async()=>{
      const rows=await sql`update ai_runs set attempts=attempts+1 where id=${run.id} and status='running' and attempts<3 returning attempts`;
      return rows.length>0;
    });
    await sql`update ai_runs set plan=${JSON.stringify(plan)}::jsonb,status='proposed',stage='Ready for review' where id=${run.id} and status='running'`;
  }catch{
    await sql`update ai_runs set status='failed',stage='Could not plan this edit. Check planner configuration or try a specific cut, trim, split, delete, or move request. No changes applied.' where id=${run.id} and status='running'`;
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

