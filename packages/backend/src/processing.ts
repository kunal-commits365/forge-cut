import {Queue,Worker,type Job} from 'bullmq';
import {redisConnection,progressChannel} from './queue.js';
import {connection as sql} from './db.js';
import {getObject} from './storage.js';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import type {Readable} from 'node:stream';
export async function download(key:string,path:string){
  const object=await getObject(key);
  await pipeline(object.Body as Readable,createWriteStream(path));
}
export async function startProcessor(kind:'index'|'render',processJob:(id:string,stage:(pct:number,name:string,eta?:number)=>Promise<void>)=>Promise<void>){
  const redis=redisConnection(),publisher=redisConnection(),queue=new Queue(kind,{connection:redis});
  const table=kind==='index'?'media_indexes':'media_exports',key=kind==='index'?'asset_id':'id';
  const worker=new Worker(kind,async(job:Job)=>{
    const {id,projectId}=job.data;
    async function update(status:string,pct:number,stage:string,eta?:number){
      await sql`update ${sql(table)} set status=${status},pct=${pct},stage=${stage} where ${sql(key)}=${id}`;
      await publisher.publish(progressChannel,JSON.stringify({jobId:job.id,type:kind,projectId,[kind==='index'?'assetId':'exportId']:id,pct,stage,eta,status}));
    }
    try{await update('running',0,'Starting');await processJob(id,(pct,name,eta)=>update('running',pct,name,eta));await update('done',100,'Ready');}
    catch(e){await update('failed',0,e instanceof Error?e.message:'Processing failed');throw e;}
  },{connection:redis,concurrency:1});
  worker.on('error',e=>console.error(e.message));
  let running=false;
  async function dispatch(){
    if(running)return;running=true;
    try{
      const rows=kind==='index'?await sql`select asset_id id, project_id from media_indexes join assets on assets.id=asset_id where media_indexes.status='queued'`:await sql`select id,project_id from media_exports where status='queued'`;
      for(const row of rows)await queue.add(kind,{id:row.id,projectId:row.project_id},{jobId:kind+'-'+row.id,removeOnComplete:true,removeOnFail:true});
    }catch(e){console.error('Queue dispatch:',(e as Error).name);}finally{running=false;}
  }
  const timer=setInterval(()=>void dispatch(),3000);await dispatch();
  async function close(){clearInterval(timer);await worker.close();await queue.close();redis.disconnect();publisher.disconnect();await sql.end();}
  process.once('SIGTERM',()=>void close());process.once('SIGINT',()=>void close());
}
