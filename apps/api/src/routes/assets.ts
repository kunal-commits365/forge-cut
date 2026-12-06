import { randomUUID } from 'node:crypto';
import type { FastifyInstance,FastifyRequest } from 'fastify';
import { z,ZodError } from 'zod';
import { InitUploadSchema,PartUrlsSchema,CompleteUploadSchema } from '@forgecut/shared';
import * as service from '../services/assets.js';
import { createIngestQueue,ingestJobId } from '@forgecut/backend/queue';
export async function assetRoutes(app:FastifyInstance,userId:(request:FastifyRequest)=>string|null) {
  const queue=createIngestQueue();
  app.addHook('onClose',async()=>{await queue.close();});
  app.addHook('preHandler',async(req,reply)=>{if(!userId(req))return reply.code(401).send({error:'Authentication required'});});
  app.setErrorHandler((error,_request,reply)=>{
    if(error instanceof ZodError)return reply.code(400).send({error:'Invalid upload request',issues:error.issues});
    if(error instanceof service.AssetError)return reply.code(error.statusCode).send({error:error.message});
    app.log.error({name:error instanceof Error?error.name:'Unknown'},'Asset request failed');
    return reply.code(503).send({error:'Storage temporarily unavailable. Resume to retry.'});
  });
  const id=(req:FastifyRequest)=>z.string().uuid().parse((req.params as {id:string}).id);
  app.post('/api/assets/init-upload',async(req,reply)=>reply.code(201).send(await service.initUpload(userId(req)!,InitUploadSchema.parse(req.body),z.string().uuid().parse(req.headers['idempotency-key'] || randomUUID()))));
  app.post('/api/assets/:id/part-urls',async req=>{const body=PartUrlsSchema.parse(req.body);return service.signParts(userId(req)!,id(req),body.uploadId,body.partNumbers);});
  app.get('/api/assets/:id/parts',async req=>service.uploadedParts(userId(req)!,id(req)));
  app.post('/api/assets/:id/complete',async req=>{
    const body=CompleteUploadSchema.parse(req.body),assetId=id(req);
    const result=await service.completeUpload(userId(req)!,assetId,body.uploadId,body.parts);
    if(result.status==='uploaded') {
      let timer:ReturnType<typeof setTimeout>|undefined;
      try {await Promise.race([queue.add('ingest',{assetId},{jobId:ingestJobId(assetId)}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Queue unavailable')),2000);})]);}
      catch {app.log.warn('Ingest queued via durable outbox');}
      finally {clearTimeout(timer);}
    }
    return result;
  });
  app.post('/api/assets/:id/abort',async req=>service.cancelUpload(userId(req)!,id(req)));
  app.get('/api/projects/:id/assets',async req=>service.assetViews(userId(req)!,id(req)));
  app.post('/api/assets/:id/retry',async req=>{
    const a=await service.ownAsset(userId(req)!,id(req));
    if(a.status!=='failed')throw new service.AssetError(409,'Only failed jobs can retry');
    const job=await queue.getJob(ingestJobId(a.id));
    if(!job || await job.getState()!=='failed')throw new service.AssetError(409,'Job is still retrying');
    await job.retry(); return {status:'queued'};
  });
}

