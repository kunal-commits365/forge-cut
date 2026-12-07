import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { describe,expect,it } from 'vitest';
import { createEmptyTimeline,type Project } from '@forgecut/shared';
import { projectRoutes } from './projects.js';
import type { ProjectRepository } from '../services/projects.js';
describe('authenticated project boundary',() => {
  async function fixture() {
    const rows = new Map<string,Project & {ownerId:string}>();
    const repo:ProjectRepository = {
      async create(ownerId,input) {
        const id = randomUUID(), project = {id,title:input.title,timeline:createEmptyTimeline(id,input)};
        rows.set(id,{...project,ownerId}); return project;
      },
      async list(ownerId) { return [...rows.values()].filter(p => p.ownerId === ownerId).map(({id,title})=>({id,title})); },
      async get(ownerId,id) { const p=rows.get(id); return p?.ownerId === ownerId ? p : undefined; },
      async remove(ownerId,id) { return rows.get(id)?.ownerId===ownerId && rows.delete(id); },
    };
    const app = Fastify();
    // Test-only identity adapter; production exclusively uses Clerk's verified getAuth().
    await app.register(async scope => projectRoutes(scope,repo,request => typeof request.headers['x-test-user'] === 'string' ? request.headers['x-test-user'] : null));
    return app;
  }
  it('requires auth, creates an empty project, and prevents cross-owner access',async () => {
    const app = await fixture();
    try {
      expect((await app.inject({method:'POST',url:'/api/projects',payload:{title:'Test'}})).statusCode).toBe(401);
      const result = await app.inject({method:'POST',url:'/api/projects',headers:{'x-test-user':'alice'},payload:{title:'Test'}});
      expect(result.statusCode).toBe(201);
      const project = result.json<Project>();
      expect(project.timeline.tracks).toEqual([]);
      expect(project.timeline.id).toBe(project.id);
      expect((await app.inject({url:`/api/projects/${project.id}`,headers:{'x-test-user':'alice'}})).statusCode).toBe(200);
      expect((await app.inject({url:`/api/projects/${project.id}`,headers:{'x-test-user':'bob'}})).statusCode).toBe(404);
      expect((await app.inject({url:'/api/projects',headers:{'x-test-user':'bob'}})).json()).toEqual([]);
      expect((await app.inject({method:'POST',url:'/api/projects',headers:{'x-test-user':'alice'},payload:{title:'Test',ownerId:'bob'}})).statusCode).toBe(400);
      const url='/api/projects/'+project.id;
      expect((await app.inject({method:'DELETE',url})).statusCode).toBe(401);
      expect((await app.inject({method:'DELETE',url,headers:{'x-test-user':'bob'}})).statusCode).toBe(404);
      expect((await app.inject({method:'DELETE',url,headers:{'x-test-user':'alice'}})).statusCode).toBe(200);
      expect((await app.inject({url,headers:{'x-test-user':'alice'}})).statusCode).toBe(404);
    } finally { await app.close(); }
  });
});

