import {describe,it,expect} from 'vitest';
import {captionLines,captionCues,gradeMatrix,defaultGrade} from './looks.js';
import type {Clip} from './timeline.js';
const clip:Clip={id:'c',trackId:'video-1',name:'shot',assetId:'asset',startMs:100,endMs:1100,sourceStartMs:500,sourceEndMs:2500,speed:2,opacity:1,volume:1,kind:'video',origin:'upload'};
describe('caption time mapping',()=>{
  for(const style of ['minimal','karaoke','hormozi'] as const)it(style+' respects trim, speed, silence and word edges',()=>{
    const [line]=captionLines(clip,[{word:'first',startMs:300,endMs:700},{word:'second',startMs:1100,endMs:1300}],style,()=>'line');
    const active=(ms:number)=>captionCues(line).filter(c=>c.start<=ms&&c.end>ms&&(style!=='karaoke'||c.color==='#65eeff')).map(c=>c.label);
    expect(active(99)).toEqual([]);expect(active(100)).toEqual(['first']);expect(active(200)).toEqual([]);expect(active(399)).toEqual([]);expect(active(400)).toEqual(['second']);
  });
  it('blends presets from identity',()=>{
    expect(gradeMatrix({...defaultGrade,intensity:0})).toBeUndefined();
    expect(gradeMatrix(defaultGrade)?.[0]).toBeCloseTo(1.056);
  });
});
