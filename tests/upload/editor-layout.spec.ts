import {test,expect} from '@playwright/test';
import {applyOperation,createEmptyTimeline} from '../../packages/shared/src/index.js';

test('laptop workspace keeps the monitor, timeline and operation decisions in view',async({page})=>{
  const id='88da6d26-73f5-432a-ad61-af14aba2444c';
  const root='/api/projects/'+id;
  const empty=applyOperation(createEmptyTimeline(id,{title:'Layout',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'});
  const timeline=applyOperation(empty,{type:'ADD_CLIP',clip:{id:'v',assetId:'asset',trackId:'video-1',name:'Take',startMs:0,endMs:2000,sourceStartMs:0,sourceEndMs:2000,speed:1,opacity:1,volume:1,kind:'video',origin:'upload'}});
  const run={id:'r',prompt:'Trim',stage:'Ready for review',status:'proposed',plan:{ops:Array.from({length:25},()=>({type:'TRIM_CLIP',clipId:'v',newEndMs:1000})),confidence:.91,rationale:Array.from({length:25},(_,i)=>'Reason '+i)}};
  let accepted:number[]=[];
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    let json:unknown=[];
    if(path===root)json={id,title:'Layout',timeline};
    if(path===root+'/ai-edit')json=[run];
    if(path===root+'/ai-edit/r/apply'){accepted=route.request().postDataJSON().acceptedOpIds;run.status='partially-applied';run.stage='Applied';json={versionId:'v2',timeline:{...timeline,version:2}};}
    if(path==='/api/assets/asset/transcript')json={status:'queued',pct:0,stage:'Queued',words:[],silences:[]};
    await route.fulfill({json});
  });
  await page.routeWebSocket('**/socket.io/**',socket=>{
    socket.send('0'+JSON.stringify({sid:'fixture',upgrades:[],pingInterval:25000,pingTimeout:20000,maxPayload:100000}));
    socket.onMessage(message=>{
      if(typeof message!=='string')return;
      if(message.startsWith('40'))socket.send('40{"sid":"fixture"}');
      if(message.includes('project:join')){
        const ack=message.match(/^42(\d+)/)?.[1];if(ack)socket.send('43'+ack+'[{"ok":true}]');
        setTimeout(()=>socket.send('42'+JSON.stringify(['job:progress',{type:'index',projectId:id,assetId:'asset',status:'running',stage:'Transcribing words',pct:42}])),300);
      }
    });
  });
  await page.setViewportSize({width:1024,height:600});
  await page.goto('/tests/editor.html#project/'+id);
  await expect(page.getByText('Loading proxy preview…')).toBeVisible();
  await expect(page.getByRole('progressbar',{name:'Transcript indexing'})).toHaveAttribute('value','42');
  await expect(page.getByText('Indexing: 42%, Transcribing words')).toBeVisible();
  const timelinePanel=page.getByRole('region',{name:'Timeline',exact:true});
  expect((await timelinePanel.boundingBox())!.height).toBeGreaterThanOrEqual(220);
  for(const el of [timelinePanel,page.getByText('Program monitor',{exact:true}),page.getByRole('button',{name:'Reject'}),page.getByRole('button',{name:/Apply 25/})])await expect(el).toBeInViewport({ratio:1});
  expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight)).toBe(true);
  await page.getByRole('tab',{name:'Captions'}).click();await expect(page.getByLabel('Caption style')).toBeVisible();
  await page.getByRole('tab',{name:'Colour'}).click();await expect(page.getByLabel('LUT preset')).toBeVisible();
  await page.getByRole('tab',{name:'AI Ops'}).click();await page.getByLabel('Review operation').selectOption('24');
  await expect(page.getByText('Reason 24')).toBeInViewport();
  await page.getByRole('button',{name:'Reject'}).click();await page.getByRole('button',{name:'Apply 24 of 25 changes'}).click();
  await expect.poll(()=>accepted.length).toBe(24);expect(accepted).not.toContain(24);
  expect(await page.evaluate(()=>[scrollY,document.querySelector('.ai-panel')!.scrollTop])).toEqual([0,0]);
});

test('default lanes fit below the preview and a V1 clip drags without scrolling',async({page})=>{
  const id='1a35b64d-c343-4183-a120-c273817f590d';
  const tracks=applyOperation(createEmptyTimeline(id,{title:'Layout',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'});
  const timeline=applyOperation(tracks,{type:'ADD_CLIP',clip:{id:'v',assetId:'asset',trackId:'video-1',name:'Take',startMs:0,endMs:2000,sourceStartMs:0,sourceEndMs:2000,speed:1,opacity:1,volume:1,kind:'video',origin:'upload'}});
  await page.route('**/api/**',route=>route.fulfill({json:new URL(route.request().url()).pathname==='/api/projects/'+id?
    {id,title:'Layout',timeline}:[]}));
  await page.route('**/api/assets/asset/transcript',route=>route.fulfill({json:{status:'queued',pct:0,stage:'Queued',words:[],silences:[]}}));
  await page.goto('/tests/editor.html#project/'+id);
  const panel=page.getByRole('region',{name:'Timeline',exact:true});
  for(const [width,height] of [[1440,900],[1280,720],[1024,600]]){
    await page.setViewportSize({width,height});
    await expect(panel).toBeInViewport({ratio:1});
    expect((await panel.boundingBox())!.height).toBeGreaterThanOrEqual(220);
    for(const track of ['video-1','video-2','audio-1','music-1']){
      await expect(panel.locator('[data-track="'+track+'"] b')).toBeInViewport({ratio:1});
    }
    expect(await panel.locator('.scroll').evaluate(el=>el.scrollHeight-el.clientHeight)).toBe(0);
    await expect(page.getByRole('button',{name:'Generate edit'})).toBeInViewport({ratio:1});
    const monitor=(await page.locator('.program .monitor').boundingBox())!;
    const frame=(await page.locator('.program canvas').boundingBox())!;
    expect(frame.width).toBeCloseTo(Math.min(monitor.width,monitor.height*16/9),0);
    expect(frame.height).toBeCloseTo(frame.width*9/16,0);
  }
  const clip=panel.getByRole('button',{name:'Take'});
  const box=(await clip.boundingBox())!;
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+40,y);
  await page.mouse.up();
  await expect.poll(async()=>(await clip.boundingBox())!.x).toBe(box.x+40);
  expect(await panel.locator('.scroll').evaluate(el=>[el.scrollTop,el.scrollLeft,window.scrollY])).toEqual([0,0,0]);
});

test('empty project shows the monitor prompt with the timeline and inspector visible',async({page})=>{
  const id='52f5c8f6-1663-45a1-b210-a33f25a00503',root='/api/projects/'+id;
  await page.route('**/api/**',route=>route.fulfill({json:new URL(route.request().url()).pathname===root?
    {id,title:'Empty project',timeline:createEmptyTimeline(id,{title:'Empty project',fps:30,aspectRatio:'9:16'})}:[]}));
  await page.goto('/tests/editor.html#project/'+id);
  for(const [width,height] of [[1280,720],[1440,900]]){
    await page.setViewportSize({width,height});
    await expect(page.getByText('Empty monitor',{exact:true})).toBeInViewport({ratio:1});
    await expect(page.getByRole('region',{name:'Timeline',exact:true})).toBeInViewport({ratio:1});
    await expect(page.getByRole('button',{name:'Generate edit'})).toBeInViewport({ratio:1});
    expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight)).toBe(true);
  }
});
