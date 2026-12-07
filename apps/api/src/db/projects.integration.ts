import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { CreateProjectSchema } from '@forgecut/shared';
import { projectRepository } from '../services/projects.js';
import { db, connection } from './client.js';
import { timelineVersions } from './schema.js';

const owner = `foundation-test-${randomUUID()}`;
let id:string|undefined;
let otherId:string|undefined;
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
  const other=await projectRepository.create(owner,CreateProjectSchema.parse({title:'Keep this project'}));
  otherId=other.id;
  const assetId=randomUUID(),exportId=randomUUID(),runId=randomUUID();
  await connection`insert into assets(id,project_id,owner_id,request_id,filename,mime,size_bytes,original_key,upload_id)
    values(${assetId},${id},${owner},${randomUUID()},'test.mp4','video/mp4',1,'test','test')`;
  await connection`insert into media_indexes(asset_id) values(${assetId})`;
  await connection`insert into index_segments(asset_id,segment,payload) values(${assetId},0,'{"words":[]}')`;
  await connection`insert into media_exports(id,project_id,version_id,snapshot) values(${exportId},${id},${versions[0].id},'{}')`;
  await connection`insert into ai_runs(id,project_id,owner_id,prompt,base_version,snapshot,status,applied_version_id)
    values(${runId},${id},${owner},'test',1,'{}','applied',${versions[0].id})`;
  assert.equal(await projectRepository.remove('different-owner',id),false);
  assert.equal(await projectRepository.remove(owner,id),true);
  const remaining=await connection`select id from projects where id=${id}
    union all select id from timeline_versions where project_id=${id}
    union all select id from assets where project_id=${id}
    union all select asset_id from media_indexes where asset_id=${assetId}
    union all select asset_id from index_segments where asset_id=${assetId}
    union all select id from media_exports where project_id=${id}
    union all select id from ai_runs where project_id=${id}`;
  assert.equal(remaining.length,0);
  assert.deepEqual(await projectRepository.get(owner,otherId),other);
  console.log('Postgres project creation, ownership and complete project deletion: passed');
} finally {
  if (id) await projectRepository.remove(owner,id);
  if (otherId) await projectRepository.remove(owner,otherId);
  await connection.end();
}

