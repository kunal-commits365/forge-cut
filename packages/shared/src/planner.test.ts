import {expect,it} from 'vitest';
import {applyPlan,PlanSchema} from './planner.js';
import {applyOperation} from './editor.js';
import {createEmptyTimeline} from './projects.js';

export function fixture(){
  let t=applyOperation(createEmptyTimeline('p',{title:'Test',fps:30,aspectRatio:'16:9'}),{type:'OPEN_TRACKS'});
  for(let i=0;i<2;i++)t=applyOperation(t,{type:'ADD_CLIP',clip:{id:'clip'+i,trackId:'video-1',assetId:'media',name:'Shot',startMs:i*1000,endMs:(i+1)*1000,sourceStartMs:0,sourceEndMs:1000,speed:1,volume:1,opacity:1,kind:'video',origin:'upload'}});
  return t;
}
const assets=[{id:'media',durationMs:1000}];
it('rejects one independent op and keeps an editable result',()=>{
  const base=fixture();
  const plan={ops:[{type:'TRIM_CLIP',clipId:'clip0',newEndMs:800},{type:'SPLIT_CLIP',clipId:'clip1',atMs:1500}],rationale:['Trim the pause','Split the second shot'],confidence:.9};
  const result=applyPlan(base,plan,assets,'run',[1]);
  expect(result.tracks[0].clips[0].endMs).toBe(1000);
  expect(result.tracks[0].clips).toHaveLength(3);
  expect(applyOperation(result,{type:'TRIM_CLIP',clipId:'clip0',newEndMs:800}).tracks[0].clips[0].endMs).toBe(800);
  expect(base.tracks[0].clips).toHaveLength(2);
});
it('reports the failing operation without mutating the base',()=>{
  const base=fixture(),before=JSON.stringify(base);
  const plan={ops:[{type:'DELETE_CLIP',clipId:'clip0'},{type:'TRIM_CLIP',clipId:'clip0',newEndMs:100}],rationale:['Delete','Trim'],confidence:.8};
  expect(()=>applyPlan(base,plan,assets,'run')).toThrow('Operation 2');
  expect(JSON.stringify(base)).toBe(before);
});
it('revalidates dependent subsets, bounds, locks, source ownership and unsupported ops',()=>{
  const base=fixture();
  const plan={ops:[{type:'MOVE_CLIP',clipId:'clip1',toTrackId:'video-2',toStartMs:1000},{type:'MOVE_CLIP',clipId:'clip0',toTrackId:'video-1',toStartMs:1000}],rationale:['Move out','Move in'],confidence:1};
  expect(()=>applyPlan(base,plan,assets,'run')).not.toThrow();
  expect(()=>applyPlan(base,plan,assets,'run',[1])).toThrow('overlap');
  expect(()=>applyPlan(base,plan,assets,'run',[0,0])).toThrow('selection');
  const trim={ops:[{type:'TRIM_CLIP',clipId:'clip1',newEndMs:2100}],rationale:['Too far'],confidence:1};
  expect(()=>applyPlan(base,trim,assets,'run')).toThrow();
  base.tracks[0].locked=true;
  expect(()=>applyPlan(base,plan,assets,'run')).toThrow('unavailable');
  base.tracks[0].locked=false;
  expect(()=>applyPlan(base,plan,[],'run')).toThrow('Source range');
  expect(PlanSchema.safeParse({ops:[{type:'ADD_CAPTION_LAYER',trackId:'caption-1',styleId:'hormozi',source:'transcript',wordSync:true}],rationale:['Caption'],confidence:1}).success).toBe(false);
});
it('maps cut boundaries through source speed and ripple deletes using the shared reducer',()=>{
  const base=fixture();base.tracks[0].clips[0].speed=2;base.tracks[0].clips[0].sourceEndMs=2000;
  const next=applyPlan(base,{ops:[{type:'CUT_RANGE',trackId:'video-1',startMs:200,endMs:400}],rationale:['Pause'],confidence:1},[{id:'media',durationMs:2000}],'run');
  expect(next.durationMs).toBe(1800);
  expect(next.tracks[0].clips[1]).toMatchObject({startMs:200,sourceStartMs:800,sourceEndMs:2000});
});
