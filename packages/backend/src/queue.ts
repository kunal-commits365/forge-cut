import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
export const redisUrl=process.env.REDIS_URL || 'redis://localhost:6379';
export const redisConnection=()=>new Redis(redisUrl,{maxRetriesPerRequest:null});
export const ingestJobId=(assetId:string)=>`ingest-${assetId}-1`;
export const progressChannel='forgecut:ingest-progress';
export function createIngestQueue() {
  const url=new URL(redisUrl);
  return new Queue<{assetId:string}>('ingest',{
    connection:{host:url.hostname,port:Number(url.port||6379),username:url.username||undefined,password:url.password?decodeURIComponent(url.password):undefined,db:Number(url.pathname.slice(1)||0),tls:url.protocol==='rediss:'?{}:undefined,maxRetriesPerRequest:1,connectTimeout:5000,commandTimeout:5000},
    defaultJobOptions:{attempts:3,backoff:{type:'exponential',delay:2000},removeOnComplete:false,removeOnFail:false},
  });
}
