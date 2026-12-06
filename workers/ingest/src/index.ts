import { Worker } from 'bullmq';
import { eq } from 'drizzle-orm';
import { db,connection } from '@forgecut/backend/db';
import { assets } from '@forgecut/backend/schema';
import { createIngestQueue,redisConnection,ingestJobId } from '@forgecut/backend/queue';
import { ingest,publisher } from './handler.js';
const queue=createIngestQueue(),workerConnection=redisConnection();
const worker=new Worker('ingest',ingest,{connection:workerConnection,concurrency:1});
worker.on('error',error=>console.error('Ingest connection error:',error.message));
worker.on('failed',(job,error)=>console.error('Ingest failed:',job?.id,error.message));
let reconciling=false;
async function reconcile(){
  if(reconciling)return;reconciling=true;
  try {
    const pending=await db.select({id:assets.id}).from(assets).where(eq(assets.status,'uploaded'));
    for(const a of pending)await queue.add('ingest',{assetId:a.id},{jobId:ingestJobId(a.id)});
  } catch {console.error('Ingest outbox will retry');} finally {reconciling=false;}
}
const timer=setInterval(()=>void reconcile(),10_000);
void reconcile();
console.log('Ingest worker listening');
for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>void(async()=>{
  clearInterval(timer);await worker.close();await queue.close();workerConnection.disconnect();publisher.disconnect();await connection.end();
})());

