import { test,expect } from './fixtures.js';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '@forgecut/backend/db';
import { assets,projects,timelineVersions } from '@forgecut/backend/schema';
import { abortMultipart,partUrl,finishMultipart,listParts,deleteObject } from '@forgecut/backend/storage';
import { projectRepository } from '../../apps/api/src/services/projects.js';
import { PART_SIZE } from '../../packages/shared/src/index.js';
test('upload ownership, idempotency, incomplete completion, quota and cancellation',async({request})=>{
  const project=await projectRepository.create('upload-e2e-owner',{title:'Upload boundary test',aspectRatio:'9:16',fps:30});
  const root='http://127.0.0.1:4100';
  const auth={Authorization:'Bearer upload-e2e-session'},other={Authorization:'Bearer upload-e2e-other'};
  try{
    const key=randomUUID(),body={projectId:project.id,filename:'test.mp4',mime:'video/mp4',size:PART_SIZE+1};
    expect((await request.post(root+'/api/assets/init-upload',{data:body})).status()).toBe(401);
    const initial=await request.post(root+'/api/assets/init-upload',{headers:{...auth,'Idempotency-Key':key},data:body});
    expect(initial.status()).toBe(201);
    const session=await initial.json(),base=root+'/api/assets/'+session.assetId;
    expect(await (await request.post(root+'/api/assets/init-upload',{headers:{...auth,'Idempotency-Key':key},data:body})).json()).toEqual(session);
    for(const [method,url,data] of [
      ['get',base+'/parts',undefined],
      ['post',base+'/part-urls',{uploadId:session.uploadId,partNumbers:[1]}],
      ['post',base+'/complete',{uploadId:session.uploadId,parts:[{partNumber:1,etag:'invalid'}]}],
      ['post',base+'/abort',{}],
      ['post',base+'/retry',{}],
      ['get',root+'/api/projects/'+project.id+'/assets',undefined],
    ] as const){
      const response=await request.fetch(url,{method,headers:other,data});
      expect(response.status()).toBe(404);
    }
    expect((await request.post(base+'/part-urls',{headers:auth,data:{uploadId:session.uploadId,partNumbers:[3]}})).status()).toBe(400);
    expect((await request.post(base+'/complete',{headers:auth,data:{uploadId:session.uploadId,parts:[{partNumber:1,etag:'invalid'}]}})).status()).toBe(400);
    for(let i=1;i<10;i++)expect((await request.post(root+'/api/assets/init-upload',{headers:auth,data:{...body,filename:`file-${i}.mp4`}})).status()).toBe(201);
    expect((await request.post(root+'/api/assets/init-upload',{headers:auth,data:body})).status()).toBe(409);
    expect((await request.post(base+'/abort',{headers:auth,data:{}})).status()).toBe(200);
    expect((await request.post(base+'/abort',{headers:auth,data:{}})).status()).toBe(200);
    expect((await request.post(base+'/part-urls',{headers:auth,data:{uploadId:session.uploadId,partNumbers:[1]}})).status()).toBe(409);
    // Simulate storage commit followed by an API crash before the DB update.
    const recovering=await (await request.post(root+'/api/assets/init-upload',{headers:auth,data:{...body,filename:'recovery.mp4',size:3}})).json();
    const [row]=await db.select().from(assets).where(eq(assets.id,recovering.assetId));
    const put=await request.put(await partUrl(row.originalKey,row.uploadId,1,3),{data:Buffer.from('abc')});expect(put.ok()).toBe(true);
    await finishMultipart(row.originalKey,row.uploadId,await listParts(row.originalKey,row.uploadId));
    expect((await request.post(root+'/api/assets/'+row.id+'/abort',{headers:auth,data:{}})).status()).toBe(409);
    expect(await (await request.get(root+'/api/assets/'+row.id+'/parts',{headers:auth})).json()).toEqual({status:'uploaded',parts:[]});
    expect(await (await request.get(root+'/api/assets/'+row.id+'/parts',{headers:auth})).json()).toEqual({status:'uploaded',parts:[]});
    await deleteObject(row.originalKey);

  }finally{
    for(const row of await db.select().from(assets).where(eq(assets.projectId,project.id)))await abortMultipart(row.originalKey,row.uploadId).catch(()=>{});
    await db.delete(assets).where(eq(assets.projectId,project.id));
    await db.delete(timelineVersions).where(eq(timelineVersions.projectId,project.id));
    await db.delete(projects).where(eq(projects.id,project.id));
  }
});


