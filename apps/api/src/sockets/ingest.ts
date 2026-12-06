import { Server } from 'socket.io';
import { createClerkClient } from '@clerk/fastify';
import type { FastifyInstance } from 'fastify';
import { redisConnection,progressChannel } from '@forgecut/backend/queue';
import { ownProject } from '../services/assets.js';
import { z } from 'zod';
export function attachIngestSocket(app:FastifyInstance) {
  const origin=process.env.WEB_ORIGIN || 'http://localhost:3000';
  const io=new Server(app.server,{cors:{origin},maxHttpBufferSize:16_384});
  const clerk=createClerkClient({secretKey:process.env.CLERK_SECRET_KEY,publishableKey:process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY});
  io.use(async(socket,next)=>{
    try {
      const token=z.string().min(1).parse(socket.handshake.auth.token);
      const state=await clerk.authenticateRequest(new Request(origin,{headers:{authorization:`Bearer ${token}`}}));
      const auth=state.toAuth();
      if(!auth?.userId)throw new Error('Unauthorized');
      socket.data.userId=auth.userId; next();
    } catch {next(new Error('Authentication required'));}
  });
  io.on('connection',socket=>{
    socket.on('project:join',async(input:unknown,ack:(result:{ok:boolean})=>void)=>{
      try {
        const projectId=z.string().uuid().parse(input);await ownProject(socket.data.userId,projectId);
        for(const room of socket.rooms)if(room.startsWith('project:'))await socket.leave(room);
        await socket.join(`project:${projectId}`);if(typeof ack==='function')ack({ok:true});
      }catch{if(typeof ack==='function')ack({ok:false});}
    });
  });
  const subscriber=redisConnection();
  void subscriber.subscribe(progressChannel).catch(()=>app.log.warn('Progress subscription reconnecting'));
  subscriber.on('message',(_channel,message)=>{
    try {const event=JSON.parse(message);if(typeof event.projectId==='string')io.to(`project:${event.projectId}`).emit('job:progress',event);if(event.type==='render'||event.type==='index')io.to(`project:${event.projectId}`).emit(event.status==='done'?(event.type==='render'?'export:done':'index:done'):event.type+':progress',event);}catch{/* ignore malformed messages */}
  });
  app.addHook('preClose',async()=>{io.disconnectSockets(true);});
  app.addHook('onClose',async()=>{subscriber.disconnect();await new Promise<void>(resolve=>io.close(()=>resolve()));});
}

