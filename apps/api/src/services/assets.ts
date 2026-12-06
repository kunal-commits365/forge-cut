import { randomUUID } from 'node:crypto';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '@forgecut/backend/db';
import { assets,projects } from '@forgecut/backend/schema';
import { startMultipart,partUrl,listParts,finishMultipart,abortMultipart,headObject,playbackUrl } from '@forgecut/backend/storage';
import { PART_SIZE,MAX_PROJECT_FILES,InitUploadSchema,mediaMime,validateParts,type AssetView,type UploadedPart } from '@forgecut/shared';
import type { z } from 'zod';
export class AssetError extends Error { constructor(public statusCode:number,message:string){super(message);} }
const missing=()=>new AssetError(404,'Asset or project not found');
export async function ownProject(owner:string,projectId:string) {
  const [p]=await db.select().from(projects).where(and(eq(projects.id,projectId),eq(projects.ownerId,owner)));
  if(!p)throw missing(); return p;
}
export async function ownAsset(owner:string,id:string) {
  const [a]=await db.select().from(assets).where(and(eq(assets.id,id),eq(assets.ownerId,owner)));
  if(!a)throw missing(); return a;
}
function session(a:typeof assets.$inferSelect) {return {assetId:a.id,uploadId:a.uploadId,key:a.originalKey,partSize:PART_SIZE,partCount:Math.ceil(a.sizeBytes/PART_SIZE)};}
export async function initUpload(owner:string,input:z.infer<typeof InitUploadSchema>,requestId:string) {
  return db.transaction(async tx=>{
    const [project]=await tx.select().from(projects).where(and(eq(projects.id,input.projectId),eq(projects.ownerId,owner))).for('update');
    if(!project)throw missing();
    const [existing]=await tx.select().from(assets).where(and(eq(assets.ownerId,owner),eq(assets.requestId,requestId)));
    if(existing) {
      if(existing.projectId!==input.projectId || existing.sizeBytes!==input.size || existing.filename!==input.filename || existing.checksumExpected!==(input.checksum || null))throw new AssetError(409,'Upload identity does not match file');
      if(existing.status==='aborted')throw new AssetError(409,'Upload was cancelled');
      return session(existing);
    }
    const current=await tx.select({id:assets.id}).from(assets).where(and(eq(assets.projectId,input.projectId),ne(assets.status,'aborted')));
    if(current.length>=MAX_PROJECT_FILES)throw new AssetError(409,'Maximum 10 files per project');
    const id=randomUUID(),key=`projects/${input.projectId}/originals/${id}/${input.filename}`;
    const mime=mediaMime(input.filename,input.mime)!;
    const uploadId=await startMultipart(key,mime);
    try {
      const [asset]=await tx.insert(assets).values({id,projectId:input.projectId,ownerId:owner,requestId,filename:input.filename,mime,sizeBytes:input.size,originalKey:key,uploadId,checksumExpected:input.checksum}).returning();
      return session(asset);
    } catch(error) { await abortMultipart(key,uploadId).catch(()=>{}); throw error; }
  });
}
export async function signParts(owner:string,id:string,uploadId:string,numbers:number[]) {
  const a=await ownAsset(owner,id);
  if(a.uploadId!==uploadId || a.status!=='uploading')throw new AssetError(409,'Upload is not active');
  if(new Set(numbers).size!==numbers.length || numbers.some(n=>n>Math.ceil(a.sizeBytes/PART_SIZE)))throw new AssetError(400,'Invalid part numbers');
  return {urls:await Promise.all(numbers.map(async partNumber=>({partNumber,url:await partUrl(a.originalKey,a.uploadId,partNumber,a.sizeBytes),expiresIn:900})))};
}
export async function uploadedParts(owner:string,id:string) {
  const a=await ownAsset(owner,id);
  if(a.status!=='uploading')return {status:a.status,parts:[]};
  try{return {status:a.status,parts:await listParts(a.originalKey,a.uploadId)};}
  catch(error){
    if((error as {name?:string}).name!=='NoSuchUpload')throw error;
    // Recover a storage completion followed by a database rollback/process crash.
    const recovered=await completeUpload(owner,id,a.uploadId,[]);
    return {status:recovered.status,parts:[]};
  }
}
export async function completeUpload(owner:string,id:string,uploadId:string,submitted:UploadedPart[]) {
  return db.transaction(async tx=>{
    const [a]=await tx.select().from(assets).where(and(eq(assets.id,id),eq(assets.ownerId,owner))).for('update');
    if(!a)throw missing();
    if(a.uploadId!==uploadId)throw new AssetError(409,'Upload identity mismatch');
    if(a.status==='aborted')throw new AssetError(409,'Upload cancelled');
    if(a.status!=='uploading')return {assetId:a.id,status:a.status};
    if(!mediaMime(a.filename,a.mime))throw new AssetError(400,'Unsupported media');
    try {
      const stored=await listParts(a.originalKey,a.uploadId);
      let actual:UploadedPart[];
      try{actual=validateParts(a.sizeBytes,stored);}catch{throw new AssetError(400,'Upload is missing parts or contains incorrect part sizes');}
      const sent=[...submitted].sort((x,y)=>x.partNumber-y.partNumber);
      if(actual.length!==sent.length || actual.some((p,i)=>p.partNumber!==sent[i]?.partNumber || p.etag!==sent[i]?.etag))throw new AssetError(400,'Parts do not match storage; resume to reconcile');
      await finishMultipart(a.originalKey,a.uploadId,actual);
    } catch(error) {
      // Completion may have succeeded before a process crash or lost response.
      if((error as {name?:string}).name!=='NoSuchUpload')throw error;
    }
    const object=await headObject(a.originalKey);
    if(object.ContentLength!==a.sizeBytes || object.ContentType!==a.mime)throw new AssetError(400,'Completed object does not match declared size or MIME');
    await tx.update(assets).set({status:'uploaded',updatedAt:new Date()}).where(eq(assets.id,id));
    // The uploaded row is the durable outbox. The worker reconciles it if Redis is unavailable.
    return {assetId:id,status:'uploaded'};
  });
}
export async function cancelUpload(owner:string,id:string) {
  return db.transaction(async tx=>{
    const [a]=await tx.select().from(assets).where(and(eq(assets.id,id),eq(assets.ownerId,owner))).for('update');
    if(!a)throw missing();
    if(a.status==='aborted')return {status:'aborted'};
    if(a.status!=='uploading')throw new AssetError(409,'Completed uploads cannot be cancelled');
    // S3-compatible stores may treat aborting an absent session as success.
    // Check for a committed object first while holding the same lock as complete.
    let committed=false;
    try{await headObject(a.originalKey);committed=true;}
    catch(error){if(!['NotFound','NoSuchKey'].includes((error as {name:string}).name))throw error;}
    if(committed)throw new AssetError(409,'Upload already completed; resume to finish processing');
    try {await abortMultipart(a.originalKey,a.uploadId);} catch(error){
      if((error as {name?:string}).name!=='NoSuchUpload')throw error;
      let completed=false;
      try{await headObject(a.originalKey);completed=true;}
      catch(headError){if(!['NotFound','NoSuchKey'].includes((headError as {name:string}).name))throw headError;}
      if(completed)throw new AssetError(409,'Upload already completed; resume to finish processing');
    }
    await tx.update(assets).set({status:'aborted',updatedAt:new Date()}).where(eq(assets.id,id));
    return {status:'aborted'};
  });
}
export async function assetViews(owner:string,projectId:string):Promise<AssetView[]> {
  await ownProject(owner,projectId);
  const rows=await db.select().from(assets).where(and(eq(assets.projectId,projectId),eq(assets.ownerId,owner),ne(assets.status,'aborted')));
  return Promise.all(rows.map(async a=>({
    id:a.id,projectId:a.projectId,filename:a.filename,sizeBytes:a.sizeBytes,status:a.status,error:a.error,
    durationMs:a.durationMs,width:a.width,height:a.height,fps:a.fps,codec:a.codec,hasAudio:a.hasAudio,checksum:a.checksum,
    ...(a.status==='indexed' && a.proxyKey ? {
      proxyUrl:await playbackUrl(a.proxyKey),
      posterUrl:a.posterKey?await playbackUrl(a.posterKey):undefined,
      spriteUrl:a.spriteKey?await playbackUrl(a.spriteKey):undefined,
      waveformUrl:a.waveformKey?await playbackUrl(a.waveformKey):undefined,
    }:{}),
  })));
}

