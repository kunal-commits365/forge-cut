import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { createEmptyTimeline, type CreateProject, type Project } from '@forgecut/shared';
import { connection, db } from '../db/client.js';
import { projects, timelineVersions } from '../db/schema.js';
export interface ProjectRepository {
  create(ownerId:string, input:CreateProject):Promise<Project>;
  list(ownerId:string):Promise<{id:string;title:string}[]>;
  get(ownerId:string, id:string):Promise<Project | undefined>;
  remove(ownerId:string, id:string):Promise<boolean>;
}
export const projectRepository:ProjectRepository = {
  async remove(ownerId,id) {
    return connection.begin(async tx => {
      const [project] = await tx`select id from projects where id=${id} and owner_id=${ownerId} for update`;
      if (!project) return false;
      await tx`delete from media_exports where project_id=${id}`;
      await tx`delete from ai_runs where project_id=${id}`;
      await tx`delete from timeline_versions where project_id=${id}`;
      // Asset deletion cascades to media_indexes and their transcript segments.
      await tx`delete from assets where project_id=${id}`;
      await tx`delete from projects where id=${id}`;
      return true;
    });
  },
  async create(ownerId,input) {
    const id = randomUUID(), timeline = createEmptyTimeline(id,input);
    await db.transaction(async tx => {
      await tx.insert(projects).values({id,ownerId,...input});
      await tx.insert(timelineVersions).values({id:randomUUID(),projectId:id,versionNumber:1,timeline,
        label:'Project created',source:'system',createdBy:ownerId});
    });
    return {id,title:input.title,timeline};
  },
  async list(ownerId) {
    return db.select({id:projects.id,title:projects.title}).from(projects)
      .where(eq(projects.ownerId,ownerId)).orderBy(desc(projects.createdAt));
  },
  async get(ownerId,id) {
    const [project] = await db.select({id:projects.id,title:projects.title,timeline:timelineVersions.timeline})
      .from(projects).innerJoin(timelineVersions,eq(projects.id,timelineVersions.projectId))
      .where(and(eq(projects.id,id),eq(projects.ownerId,ownerId)))
      .orderBy(desc(timelineVersions.versionNumber)).limit(1);
    return project;
  },
};

