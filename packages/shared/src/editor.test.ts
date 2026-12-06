import {expect,it} from 'vitest';
import {applyOperation} from './editor.js';
import {createEmptyTimeline} from './projects.js';
it('preserves source ranges through split, trim, move and ripple delete',()=>{
  const empty=applyOperation(createEmptyTimeline('p',{title:'Test',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'});
  const added=applyOperation(empty,{type:'ADD_CLIP',clip:{id:'a',trackId:'video-1',name:'Shot',assetId:'x',startMs:0,endMs:1000,sourceStartMs:100,sourceEndMs:2100,speed:2,opacity:1,volume:1,origin:'upload',kind:'video'}});
  const split=applyOperation(added,{type:'SPLIT_CLIP',clipId:'a',rightId:'b',atMs:400});
  const trimmed=applyOperation(split,{type:'TRIM_CLIP',clipId:'b',newEndMs:900});
  const ripple=applyOperation(trimmed,{type:'DELETE_CLIP',clipId:'a'});
  const moved=applyOperation(ripple,{type:'MOVE_CLIP',clipId:'b',toTrackId:'video-2',toStartMs:20});
  expect(moved.tracks[1].clips[0]).toMatchObject({startMs:20,endMs:520,sourceStartMs:900,sourceEndMs:1900});
  expect(added.tracks[0].clips).toHaveLength(1);
});
