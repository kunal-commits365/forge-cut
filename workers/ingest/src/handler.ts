import { createHash } from 'node:crypto';
import { createReadStream,createWriteStream } from 'node:fs';
import { mkdtemp,rm,stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform,Readable } from 'node:stream';
import { eq,sql } from 'drizzle-orm';
import type { Job } from 'bullmq';
import { db } from '@forgecut/backend/db';
import { assets } from '@forgecut/backend/schema';
import { getObject,putObject } from '@forgecut/backend/storage';
import { progressChannel,redisConnection,ingestJobId } from '@forgecut/backend/queue';
import { probeVideo,buildMedia } from './media.js';
export const publisher=redisConnection();
export async function virusScanHook(path:string):Promise<'deferred'> { if(!path)throw new Error('Scan input missing'); return 'deferred'; }
export async function ingest(job:Job<{assetId:string}>) {
  const [asset]=await db.select().from(assets).where(eq(assets.id,job.data.assetId));
  if(!asset || asset.status==='aborted' || asset.status==='indexed')return;
  if(!['uploaded','indexing','failed'].includes(asset.status))throw new Error('Asset is not ready for ingest');
  const directory=await mkdtemp(join(tmpdir(),'forgecut-ingest-'));
  const stage=async(pct:number,name:string)=>{
    const event={jobId:ingestJobId(asset.id),assetId:asset.id,projectId:asset.projectId,type:'ingest',pct,stage:name};
    await job.updateProgress(event);await publisher.publish(progressChannel,JSON.stringify(event));
  };
  try {
    await db.update(assets).set({status:'indexing',error:null,updatedAt:new Date()}).where(eq(assets.id,asset.id));
    await stage(5,'Verifying uploaded file');
    const source=join(directory,'source'),object=await getObject(asset.originalKey);
    const hash=createHash('sha256');let length=0;
    const check=new Transform({transform(chunk:Buffer,_encoding,callback){
      length+=chunk.length;if(length>asset.sizeBytes){callback(new Error('Original exceeds declared size'));return;}
      hash.update(chunk);callback(null,chunk);
    }});
    if(!object.Body)throw new Error('Original missing from storage');
    await pipeline(object.Body as Readable,check,createWriteStream(source));
    const checksum=hash.digest('hex');
    if(length!==asset.sizeBytes || (asset.checksumExpected && checksum!==asset.checksumExpected))throw new Error('Uploaded file checksum or size mismatch');
    await virusScanHook(source);
    const info=await probeVideo(source,asset.filename);
    await db.update(assets).set({...info,checksum,updatedAt:new Date()}).where(eq(assets.id,asset.id));
    await stage(20,'Metadata ready');
    const outputs=await buildMedia(source,directory,info,stage);
    const keys={proxyKey:`proxies/${asset.id}.mp4`,posterKey:`thumbs/${asset.id}/poster.jpg`,spriteKey:`thumbs/${asset.id}/sprite.jpg`,waveformKey:`waveforms/${asset.id}.json`};
    await stage(95,'Saving proxy and previews');
    for(const [path,key,mime] of [[outputs.proxy,keys.proxyKey,'video/mp4'],[outputs.poster,keys.posterKey,'image/jpeg'],[outputs.sprite,keys.spriteKey,'image/jpeg'],[outputs.waveform,keys.waveformKey,'application/json']]) {
      await putObject(key,createReadStream(path),mime,(await stat(path)).size);
    }
    await db.transaction(async tx=>{
      await tx.update(assets).set({...keys,...info,checksum,status:'indexed',error:null,updatedAt:new Date()}).where(eq(assets.id,asset.id));
      await tx.execute(sql`insert into media_indexes(asset_id) values(${asset.id}) on conflict do nothing`);
    });
    await stage(100,'Ready');
  } catch(error) {
    const final=job.attemptsMade+1 >= (job.opts.attempts || 1);
    await db.update(assets).set({status:final?'failed':'indexing',error:error instanceof Error?error.message:'Ingest failed',updatedAt:new Date()}).where(eq(assets.id,asset.id));
    await stage(0,final?'Failed':'Retrying ingest').catch(()=>{});
    throw error;
  } finally {await rm(directory,{recursive:true,force:true});}
}

