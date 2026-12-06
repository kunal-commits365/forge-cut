import { test,expect } from './fixtures.js';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '@forgecut/backend/db';
import { assets,projects,timelineVersions } from '@forgecut/backend/schema';
import { abortMultipart } from '@forgecut/backend/storage';
import { projectRepository } from '../../apps/api/src/services/projects.js';
test('pause aborts active transfer; resume and cancel clean the session',async({page,context,request})=>{
  const project=await projectRepository.create('upload-e2e-owner',{title:'Control test '+randomUUID(),aspectRatio:'9:16',fps:30});
  let started=0;
  page.on('console',message=>{if(message.type()==='warning')console.log(message.text());});
  await context.route('http://localhost:9000/**',async route=>{
    if(route.request().method()==='PUT'){started++;await new Promise(r=>setTimeout(r,2000));}
    await route.continue().catch(()=>{});
  });
  try{
    await page.goto('/tests/upload.html?projectId='+project.id);
    await page.getByLabel('Add videos',{exact:true}).setInputFiles({name:'pause.mp4',mimeType:'video/mp4',buffer:Buffer.alloc(10*1024**2)});
    await expect.poll(()=>started,{timeout:30_000}).toBeGreaterThan(0);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await expect(page.getByRole('button',{name:'Resume',exact:true})).toBeVisible();
    const [asset]=await db.select().from(assets).where(eq(assets.projectId,project.id));
    await page.reload();
    await expect(page.getByRole('button',{name:'Resume',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Resume',exact:true}).click();
    const needsFile=await page.getByText('Reselect the original file to resume',{exact:true}).waitFor({timeout:2000}).then(()=>true).catch(()=>false);
    if(needsFile)await page.getByLabel('Reselect pause.mp4',{exact:true}).setInputFiles({name:'pause.mp4',mimeType:'video/mp4',buffer:Buffer.alloc(10*1024**2)});
    await expect(page.getByRole('button',{name:'Pause',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Cancel',exact:true}).click();
    await expect.poll(async()=>{const [a]=await db.select().from(assets).where(eq(assets.id,asset.id));return a.status;}).toBe('aborted');
    const response=await request.get('http://127.0.0.1:4100/api/assets/'+asset.id+'/parts',{headers:{Authorization:'Bearer upload-e2e-session'}});
    expect(await response.json()).toEqual({status:'aborted',parts:[]});
    await expect(page.getByRole('button',{name:'Resume',exact:true})).toHaveCount(0);
  }finally{
    for(const a of await db.select().from(assets).where(eq(assets.projectId,project.id)))await abortMultipart(a.originalKey,a.uploadId).catch(()=>{});
    await db.delete(assets).where(eq(assets.projectId,project.id));
    await db.delete(timelineVersions).where(eq(timelineVersions.projectId,project.id));
    await db.delete(projects).where(eq(projects.id,project.id));
  }
});

