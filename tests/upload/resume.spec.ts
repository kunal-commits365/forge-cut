import { test,expect } from './fixtures.js';
import { randomUUID,createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from '@forgecut/backend/db';
import { assets,projects,timelineVersions } from '@forgecut/backend/schema';
import { deleteObject,getObject } from '@forgecut/backend/storage';
import { projectRepository } from '../../apps/api/src/services/projects.js';
import { createIngestQueue,ingestJobId } from '@forgecut/backend/queue';
import type { Readable } from 'node:stream';
test('500 MiB upload resumes after tab close, matches SHA256 and plays only proxy',async({context,page,request})=>{
  const project=await projectRepository.create('upload-e2e-owner',{title:`Upload acceptance ${randomUUID()}`,aspectRatio:'16:9',fps:30});
  page.on('pageerror',error=>console.log('Browser error:',error.message));
  console.log('Project created; opening uploader');
  const fixture=resolve('.test-artifacts/upload-500mb.mp4');
  try{
    let afterReopen=false;const resumedParts:number[]=[];
    await context.route('http://localhost:9000/**',async route=>{if(route.request().method()==='PUT'){if(afterReopen)resumedParts.push(Number(new URL(route.request().url()).searchParams.get('partNumber')));await new Promise(r=>setTimeout(r,200));}await route.continue().catch(()=>{});});
    await page.goto(`/tests/upload.html?projectId=${project.id}`);
    await expect(page.getByLabel('Add videos',{exact:true})).toBeVisible({timeout:30_000});
    console.log('Selecting fixture');
    await page.getByLabel('Add videos',{exact:true}).setInputFiles(fixture,{timeout:60_000});
    console.log('Fixture selected');
    const progress=page.getByRole('progressbar',{name:'Upload upload-500mb.mp4'});
    await expect.poll(async()=>Number(await progress.getAttribute('value'))/(500*1024**2),{timeout:180_000,intervals:[100]}).toBeGreaterThanOrEqual(0.5);
    expect(Number(await progress.getAttribute('value'))).toBeLessThan(500*1024**2);
    console.log('Closing at midpoint');
    await page.close();
    const [pending]=await db.select().from(assets).where(eq(assets.projectId,project.id));
    const beforeResume=await (await request.get('http://127.0.0.1:4100/api/assets/'+pending.id+'/parts',{headers:{Authorization:'Bearer upload-e2e-session'}})).json();
    const confirmed=new Set<number>(beforeResume.parts.map((p:{partNumber:number})=>p.partNumber));
    expect(confirmed.size).toBeGreaterThan(20);afterReopen=true;
    const resumed=await context.newPage();await resumed.goto(`/tests/upload.html?projectId=${project.id}`);
    await expect(resumed.getByRole('button',{name:'Resume',exact:true})).toBeVisible();
    await resumed.getByRole('button',{name:'Resume',exact:true}).click();
    console.log('Resuming persisted upload');
    const needsFile=await resumed.getByText('Reselect the original file to resume',{exact:true}).waitFor({state:'visible',timeout:5000}).then(()=>true).catch(()=>false);
    if(needsFile){console.log('Browser file cache unavailable; verifying same-file reselection');await resumed.getByLabel('Reselect upload-500mb.mp4',{exact:true}).setInputFiles(fixture);}

    await expect(resumed.getByRole('button',{name:'Play proxy: upload-500mb.mp4'})).toBeVisible({timeout:300_000});
    const [asset]=await db.select().from(assets).where(eq(assets.projectId,project.id));
    const digest=createHash('sha256');for await(const chunk of createReadStream(fixture))digest.update(chunk);
    expect(resumedParts.length).toBeGreaterThan(0);expect(resumedParts.some(p=>confirmed.has(p))).toBe(false);
    expect(asset.checksum).toBe(digest.digest('hex'));
    const storedHash=createHash('sha256'),object=await getObject(asset.originalKey);
    for await(const chunk of object.Body as Readable)storedHash.update(chunk);
    expect(storedHash.digest('hex')).toBe(asset.checksum);
    const repeated=await request.post('http://127.0.0.1:4100/api/assets/'+asset.id+'/complete',{headers:{Authorization:'Bearer upload-e2e-session'},data:{uploadId:asset.uploadId,parts:[{partNumber:1,etag:'already-completed'}]}});
    expect(repeated.status()).toBe(200);expect((await repeated.json()).status).toBe('indexed');
    expect(asset.width).toBe(320);expect(asset.durationMs).toBeGreaterThan(2900);
    await resumed.getByRole('button',{name:'Play proxy: upload-500mb.mp4'}).click();
    const video=resumed.getByLabel('Media proxy preview');
    expect(await video.getAttribute('src')).toContain('/proxies/');
    await video.evaluate((element:HTMLVideoElement)=>element.play());
    await expect.poll(()=>video.evaluate((element:HTMLVideoElement)=>element.currentTime),{timeout:30_000}).toBeGreaterThan(0.1);
    await resumed.screenshot({path:'.test-artifacts/upload-acceptance.png',fullPage:true});
  }finally{
    const rows=await db.select().from(assets).where(eq(assets.projectId,project.id));
    const queue=createIngestQueue();
    for(const row of rows){
      const job=await queue.getJob(ingestJobId(row.id));await job?.remove().catch(()=>{});
      for(const key of [row.originalKey,row.proxyKey,row.posterKey,row.spriteKey,row.waveformKey])if(key)await deleteObject(key).catch(()=>{});
    }
    await queue.close();
    await db.delete(assets).where(eq(assets.projectId,project.id));
    await db.delete(timelineVersions).where(eq(timelineVersions.projectId,project.id));
    await db.delete(projects).where(eq(projects.id,project.id));
  }
});

