import { describe, expect, it } from 'vitest';
import { CreateProjectSchema, createEmptyTimeline, TimelineSchema, TimelineOpSchema, validateTimelineOp } from './index.js';
describe('timeline contracts',() => {
  const timeline = createEmptyTimeline('project',CreateProjectSchema.parse({title:'First project'}));
  it('creates a canonical empty timeline',() => {
    expect(TimelineSchema.parse(timeline)).toMatchObject({version:1,width:1080,height:1920,durationMs:0,tracks:[]});
    expect(createEmptyTimeline('wide',CreateProjectSchema.parse({title:'Wide',aspectRatio:'16:9'}))).toMatchObject({width:1920,height:1080});
  });
  it('rejects unknown operations and command payloads',() => {
    expect(TimelineOpSchema.safeParse({type:'RUN_COMMAND',command:'untrusted'}).success).toBe(false);
    expect(TimelineOpSchema.safeParse({type:'DELETE_CLIP',clipId:'a',command:'untrusted'}).success).toBe(false);
  });
  it('rejects invalid time, volume, speed and target values',() => {
    for (const op of [
      {type:'CUT_RANGE',trackId:'v',startMs:-1,endMs:10},
      {type:'CUT_RANGE',trackId:'v',startMs:10,endMs:5},
      {type:'SET_SPEED',clipId:'c',speed:0},
      {type:'SET_VOLUME',clipId:'c',volume:2},
      {type:'TRIM_CLIP',clipId:'c'},
      {type:'APPLY_LUT_FILTER',filterId:'warm',intensity:1},
    ]) expect(TimelineOpSchema.safeParse(op).success).toBe(false);
  });
  it('checks project context',() => {
    const t = {...timeline,tracks:[{id:'v',type:'video' as const,name:'Video',order:0,locked:false,muted:false,visible:true,clips:[]}]};
    expect(() => validateTimelineOp({type:'DELETE_CLIP',clipId:'missing'},t,[])).toThrow('Unknown clip');
    expect(() => validateTimelineOp({type:'INSERT_BROLL',trackId:'v',atMs:0,durationMs:10,assetId:'foreign',sourceStartMs:0,reason:'test'},t,[])).toThrow('Asset is not in project');
    expect(() => validateTimelineOp({type:'CUT_RANGE',trackId:'v',startMs:0,endMs:10},t,[])).toThrow('Time outside timeline');
  });
  it('rejects invalid duration and project input',() => {
    expect(TimelineSchema.safeParse({...timeline,durationMs:1}).success).toBe(false);
    expect(CreateProjectSchema.safeParse({title:'  ',ownerId:'forged'}).success).toBe(false);
  });
});

