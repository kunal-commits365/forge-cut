import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { CreateProjectSchema } from '@forgecut/shared';
import { projectRepository } from '../services/projects.js';
import { db, connection } from './client.js';
import { projects, timelineVersions } from './schema.js';

const owner = `foundation-test-${randomUUID()}`;
let id:string|undefined;
try {
  const created = await projectRepository.create(owner,CreateProjectSchema.parse({title:'Foundation integration test'}));
  id = created.id;
  assert.equal(created.timeline.id,id);
  assert.deepEqual(created.timeline.tracks,[]);
  assert.deepEqual(await projectRepository.get(owner,id),created);
  assert.equal(await projectRepository.get('different-owner',id),undefined);
  assert.deepEqual(await projectRepository.list(owner),[{id,title:created.title}]);
  const versions = await db.select().from(timelineVersions).where(eq(timelineVersions.projectId,id));
  assert.equal(versions.length,1);
  assert.equal(versions[0].createdBy,owner);
  assert.equal(versions[0].versionNumber,1);
  console.log('Postgres project persistence, ownership and initial snapshot: passed');
} finally {
  if (id) await db.transaction(async tx => {
    await tx.delete(timelineVersions).where(eq(timelineVersions.projectId,id!));
    await tx.delete(projects).where(eq(projects.id,id!));
  });
  await connection.end();
}

