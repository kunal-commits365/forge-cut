import { test,expect } from './fixtures.js';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '@forgecut/backend/db';
import { assets,projects,timelineVersions } from '@forgecut/backend/schema';
import { projectRepository } from '../../apps/api/src/services/projects.js';

test('add from Media, split, undo and play the indexed proxy',async({page})=>{
  const owner='upload-e2e-owner',p=await projectRepository.create(owner,{title:'Preview test',fps:30,aspectRatio:'16:9'});
  const asset=randomUUID();
  try{
    await db.insert(assets).values({id:asset,ownerId:owner,projectId:p.id,requestId:randomUUID(),filename:'camera.webm',mime:'video/webm',sizeBytes:1024,uploadId:randomUUID(),originalKey:'test/'+asset+'/original',proxyKey:'test/'+asset+'/proxy.webm',durationMs:1000,status:'indexed'});
    await page.goto('/tests/editor.html#project/'+p.id);
    const bytes=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
      const ctx=canvas.getContext('2d')!,stream=canvas.captureStream(15),rec=new MediaRecorder(stream,{mimeType:'video/webm'});
      const result=new Promise<Blob>(resolve=>rec.ondataavailable=e=>resolve(e.data));rec.start();
      let i=0;const timer=setInterval(()=>{ctx.fillStyle=i++%2?'red':'blue';ctx.fillRect(0,0,64,64);},50);
      await new Promise(resolve=>setTimeout(resolve,1250));clearInterval(timer);rec.stop();
      const blob=await result;stream.getTracks().forEach(t=>t.stop());return Array.from(new Uint8Array(await blob.arrayBuffer()));
    });
    await page.route('**/'+asset+'/proxy.webm*',route=>route.fulfill({contentType:'video/webm',body:Buffer.from(bytes)}));
    await page.getByRole('button',{name:'Add to timeline'}).click();
    const video=page.locator('.monitor video[src]');
    await expect(video).toHaveAttribute('src',/proxy\.webm/);
    await page.getByRole('button',{name:'Play',exact:true}).click();
    await expect.poll(()=>video.evaluate((el:HTMLVideoElement)=>el.currentTime)).toBeGreaterThan(.1);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.keyboard.press('s');await expect(page.locator('.segment')).toHaveCount(2);
    await page.getByRole('button',{name:'Undo'}).click();await expect(page.locator('.segment')).toHaveCount(1);
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await expect(page.getByRole('status').first()).toContainText('Saved');
  }finally{
    await page.close();await db.delete(assets).where(eq(assets.id,asset));await db.delete(timelineVersions).where(eq(timelineVersions.projectId,p.id));await db.delete(projects).where(eq(projects.id,p.id));
  }
});
