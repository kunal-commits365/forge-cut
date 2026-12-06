import {processingRoutes} from '../src/routes/processing.js';
import {timelineRoutes} from '../src/routes/timeline.js';
import {projectRoutes} from '../src/routes/projects.js';
import {projectRepository} from '../src/services/projects.js';
import { Worker } from 'bullmq';
import { ingest,publisher } from '../../../workers/ingest/src/handler.js';
﻿// Isolated integration server. Not imported by the production entry point.
import Fastify from 'fastify';
import { Server } from 'socket.io';
import { assetRoutes } from '../src/routes/assets.js';
import { progressChannel,redisConnection } from '@forgecut/backend/queue';
import { connection } from '@forgecut/backend/db';
import { ownProject } from '../src/services/assets.js';
const workerConnection=redisConnection();
const worker=new Worker('ingest',ingest,{connection:workerConnection,concurrency:1});
worker.on('error',error=>console.error(error.message));
const app=Fastify();
await app.register(async scope=>assetRoutes(scope,req=>req.headers.authorization==='Bearer upload-e2e-session'?'upload-e2e-owner':req.headers.authorization==='Bearer upload-e2e-other'?'upload-e2e-other':null));
await app.register(async scope=>timelineRoutes(scope,req=>req.headers.authorization==='Bearer upload-e2e-session'?'upload-e2e-owner':null));
await app.register(async scope=>projectRoutes(scope,projectRepository,req=>req.headers.authorization==='Bearer upload-e2e-session'?'upload-e2e-owner':null));
await app.register(async scope=>processingRoutes(scope,req=>req.headers.authorization==='Bearer upload-e2e-session'?'upload-e2e-owner':null));
if(process.env.FORGECUT_SPEECH_TEST==='1'){
  await import('../../../workers/index/src/index.js');await import('../../../workers/render/src/index.js');
}
const io=new Server(app.server);
io.use((socket,next)=>next(socket.handshake.auth.token==='upload-e2e-session'?undefined:new Error('Unauthorized')));
io.on('connection',socket=>socket.on('project:join',async(id:string,ack:(value:{ok:boolean})=>void)=>{
  try{await ownProject('upload-e2e-owner',id);await socket.join(`project:${id}`);ack({ok:true});}catch{ack({ok:false});}
}));
const redis=redisConnection();await redis.subscribe(progressChannel);
redis.on('message',(_channel,message)=>{const event=JSON.parse(message);io.to(`project:${event.projectId}`).emit('job:progress',event);});
app.get('/health',async()=>({ok:true}));
await app.listen({host:'127.0.0.1',port:4100});
for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>void(async()=>{await worker.close();workerConnection.disconnect();publisher.disconnect();redis.disconnect();io.close();await app.close();await connection.end();})());
