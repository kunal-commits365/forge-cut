import {test,expect} from './fixtures.js';
import {applyOperation,type Clip} from '../../packages/shared/src/index.js';
import {projectRepository} from '../../apps/api/src/services/projects.js';
import {db} from '@forgecut/backend/db';
import {projects,timelineVersions} from '@forgecut/backend/schema';
import {eq} from 'drizzle-orm';
test('500 clips scroll and scrub, save and reload',async({page,request})=>{
  const owner='upload-e2e-owner',project=await projectRepository.create(owner,{title:'Stress timeline',aspectRatio:'16:9',fps:30});
  const url='http://127.0.0.1:4100/api/projects/'+project.id,headers={Authorization:'Bearer upload-e2e-session'};
  try{
    let timeline=applyOperation(project.timeline,{type:'OPEN_TRACKS'});
    for(let i=0;i<500;i++){
      const clip:Clip={id:'clip-'+i,name:'Shot '+i,trackId:'video-1',assetId:null,kind:'video',startMs:i*1000,endMs:(i+1)*1000,sourceStartMs:0,sourceEndMs:1000,volume:1,opacity:1,speed:1,origin:'user'};
      timeline=applyOperation(timeline,{type:'ADD_CLIP',clip});
    }
    expect((await request.put(url+'/timeline',{headers,data:{base:1,checkpoint:true,timeline}})).ok()).toBe(true);
    await page.goto('/tests/editor.html#project/'+project.id);
    await expect(page.getByRole('heading',{name:'Program monitor'})).toBeVisible();
    const timings=await page.evaluate(async()=>{
      const el=document.querySelector<HTMLElement>('.scroll')!,ruler=document.querySelector<HTMLElement>('.ruler')!,samples:number[]=[];
      for(let i=0;i<40;i++){const then=performance.now();el.scrollLeft=i*700;ruler.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:300,buttons:1}));
        await new Promise(requestAnimationFrame);samples.push(performance.now()-then);}
      return samples.sort((a,b)=>a-b);
    });
    console.log('500-clip scroll/scrub p95 (ms)',timings[37]);expect(timings[37]).toBeLessThan(100);
    expect(await page.locator('.segment').count()).toBeLessThan(35);
    await page.locator('.segment').nth(2).click();await page.getByRole('button',{name:'Ripple delete'}).click();
    await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('status').first()).toContainText('Saved');
    const saved=(await (await request.get(url,{headers})).json()).timeline;
    expect(saved.tracks[0].clips.length).toBe(499);
    const response=page.waitForResponse(r=>r.url().endsWith('/api/projects/'+project.id));await page.reload();
    expect((await (await response).json()).timeline).toEqual(saved);await expect(page.getByRole('heading',{name:'Program monitor'})).toBeVisible();
  }finally{await db.delete(timelineVersions).where(eq(timelineVersions.projectId,project.id));await db.delete(projects).where(eq(projects.id,project.id));}
});
