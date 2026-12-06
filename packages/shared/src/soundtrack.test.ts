import {expect,it} from 'vitest';
import {applyOperation,createEmptyTimeline,matchKeyword,speechOnTimeline,type Clip} from './index.js';
it('places stock footage on the matched word in a trimmed and sped-up clip',()=>{
  let timeline=applyOperation(createEmptyTimeline('p',{title:'test',aspectRatio:'16:9',fps:30}),{type:'OPEN_TRACKS'});
  const clip:Clip={id:'v',assetId:'dialogue',trackId:'video-1',name:'Dialogue',startMs:1000,endMs:4000,sourceStartMs:2000,sourceEndMs:8000,speed:2,kind:'video',origin:'upload',volume:1,opacity:1};
  timeline=applyOperation(timeline,{type:'ADD_CLIP',clip});
  const words=[{word:'Scaling',startMs:4000,endMs:4200},{word:'databases.',startMs:4250,endMs:4600}];
  const [atMs]=matchKeyword([clip],new Map([['dialogue',words]]),'scaling databases');
  expect(atMs).toBe(2000);
  const op={type:'INSERT_BROLL' as const,atMs,trackId:'video-2',durationMs:1200,assetId:'stock',sourceStartMs:0,reason:'match'};
  timeline=applyOperation(timeline,{type:'INSERT_STOCK',op,assetDuration:1500,name:'Stock',clipId:'b'});
  expect(timeline.tracks[1].clips[0]).toMatchObject({startMs:2000,endMs:3200,volume:0});
  timeline=applyOperation(timeline,{type:'DUCK_MUSIC',enabled:true,speech:{dialogue:words}});
  expect(speechOnTimeline(timeline)).toMatchObject([{startMs:2000,endMs:2300}]);
});
