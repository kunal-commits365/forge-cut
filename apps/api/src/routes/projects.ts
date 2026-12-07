import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { CreateProjectSchema } from '@forgecut/shared';
import type { ProjectRepository } from '../services/projects.js';
export async function projectRoutes(app:FastifyInstance, repo:ProjectRepository, userId:(request:FastifyRequest)=>string|null) {
  app.addHook('preHandler', async (request,reply) => {
    if (!userId(request)) return reply.code(401).send({error:'Authentication required'});
  });
  app.post('/api/projects',async (request,reply) => {
    const parsed = CreateProjectSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({error:'Invalid project',issues:parsed.error.issues});
    return reply.code(201).send(await repo.create(userId(request)!,parsed.data));
  });
  app.get('/api/projects',async request => repo.list(userId(request)!));
  app.delete<{Params:{id:string}}>('/api/projects/:id',async (request,reply) => {
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return reply.code(400).send({error:'Invalid project ID'});
    if (!await repo.remove(userId(request)!,id.data)) return reply.code(404).send({error:'Project not found'});
    return {deleted:true};
  });
  app.get<{Params:{id:string}}>('/api/projects/:id',async (request,reply) => {
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return reply.code(400).send({error:'Invalid project ID'});
    const project = await repo.get(userId(request)!,id.data);
    if (!project) return reply.code(404).send({error:'Project not found'});
    return project;
  });
}

