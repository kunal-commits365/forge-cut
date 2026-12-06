import {processingRoutes} from './routes/processing.js';
import {aiRoutes} from './routes/ai.js';
import { timelineRoutes } from './routes/timeline.js';
import { assetRoutes } from './routes/assets.js';
import { attachIngestSocket } from './sockets/ingest.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import { clerkPlugin, getAuth } from '@clerk/fastify';
import { projectRoutes } from './routes/projects.js';
import { projectRepository } from './services/projects.js';
export async function buildApp() {
  const app = Fastify({logger:{redact:['req.headers.authorization','req.headers.cookie']}});
  await app.register(cors,{origin:process.env.WEB_ORIGIN || 'http://localhost:3000'});
  app.get('/health',async () => ({status:'ok'}));
  const publishableKey = process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY;
  if (process.env.CLERK_SECRET_KEY && publishableKey) {
    await app.register(clerkPlugin,{publishableKey,secretKey:process.env.CLERK_SECRET_KEY});
    await app.register(async scope => assetRoutes(scope,req=>getAuth(req).userId));
    await app.register(async scope=>timelineRoutes(scope,req=>getAuth(req).userId));
    await app.register(async scope=>processingRoutes(scope,req=>getAuth(req).userId));
    await app.register(async scope=>aiRoutes(scope,req=>getAuth(req).userId));
    attachIngestSocket(app);
    await app.register(async scope => projectRoutes(scope,projectRepository,req => {
      const auth = getAuth(req);
      if (!auth.userId) {
        const diagnostic = (auth as unknown as { debug?: () => { reason?: string } }).debug?.();
        req.log.warn({ hasBearer: Boolean(req.headers.authorization), reason: diagnostic?.reason }, 'Clerk did not authenticate the session');
      }
      return auth.userId;
    }));
  } else {
    app.all('/api/*',async (_request,reply) => reply.code(503).send({error:'Configure Clerk keys to enable authenticated API routes'}));
    app.log.warn('Clerk keys missing; project routes are disabled');
  }
  return app;
}

