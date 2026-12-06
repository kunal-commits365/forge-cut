import {expect,it} from 'vitest';
import {applyOperation,createEmptyTimeline,versionDiff} from './index.js';
it('summarizes accepted AI operations and falls back to content differences for manual snapshots',()=>{
  const initial=createEmptyTimeline('project',{title:'Test',fps:30,aspectRatio:'16:9'});
  const tracks=applyOperation(initial,{type:'OPEN_TRACKS'});
  expect(versionDiff(undefined,initial)).toBe('Initial timeline');
  expect(versionDiff(tracks,{...tracks,version:99})).toBe('No editing changes');
  expect(versionDiff(initial,tracks)).toContain('track layout change');
  expect(versionDiff(initial,tracks,['CUT_RANGE','CUT_RANGE','INSERT_BROLL'])).toBe('2 cuts, 1 B-roll insertion');
  const added=applyOperation(tracks,{type:'ADD_CLIP',clip:{id:'b',assetId:'media',trackId:'video-2',kind:'video',name:'Stock',startMs:0,endMs:400,sourceStartMs:0,sourceEndMs:400,speed:1,opacity:1,volume:0,origin:'user'}});
  expect(versionDiff(tracks,added)).toContain('B-roll clip added');
  expect(versionDiff(added,applyOperation(added,{type:'TRIM_CLIP',clipId:'b',newEndMs:300}))).toContain('trim');
});
