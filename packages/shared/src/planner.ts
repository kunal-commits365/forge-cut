import { z } from 'zod';
import { TimelineOpSchema, validateTimelineOp, type TimelineOp } from './ops.js';
import { TimelineSchema, type Timeline } from './timeline.js';
import { applyOperation, type Edit } from './editor.js';
import { captionLines, captionStyles, gradeNames } from './looks.js';
import type { WordTiming } from './timeline.js';

export const plannerTypes = ['CUT_RANGE','SPLIT_CLIP','TRIM_CLIP','DELETE_CLIP','MOVE_CLIP','ADD_CAPTION_LAYER','INSERT_BROLL','APPLY_LUT_FILTER'] as const;
export const PlanSchema = z.object({
  ops:z.array(TimelineOpSchema).min(1).max(100),
  rationale:z.array(z.string().trim().min(1).max(1000)),
  confidence:z.number().min(0).max(1),
}).strict().superRefine((v,ctx)=>{
  if(v.ops.length!==v.rationale.length)ctx.addIssue({code:'custom',message:'One rationale is required per operation'});
  for(const op of v.ops)if(!(plannerTypes as readonly string[]).includes(op.type))ctx.addIssue({code:'custom',message:'This operation is not available in this release'});
});
export type Plan=z.infer<typeof PlanSchema>;
export interface PlannerAsset {id:string;durationMs:number;brollReady?:boolean}
export interface PlannerTranscript {assetId:string;words:WordTiming[];silences:{startMs:number;endMs:number}[]}
export interface PlannerRun {
  id:string;prompt:string;styleRef?:string;status:string;stage:string;
  plan:Plan|null;baseVersion:number;appliedVersionId:string|null;
}
export class PlanOperationError extends Error {
  constructor(public opIndex:number, message:string){super('Operation '+(opIndex+1)+': '+message);}
}

// The input is immutable. Only return a snapshot after the entire selection validates.
export function applyPlan(base:Timeline,planInput:unknown,assets:PlannerAsset[],runId:string,accepted?:number[],transcript:PlannerTranscript[]=[]):Timeline {
  const plan=PlanSchema.parse(planInput);
  const selection=accepted??plan.ops.map((_,i)=>i);
  if(new Set(selection).size!==selection.length||selection.some(i=>!Number.isInteger(i)||i<0||i>=plan.ops.length))throw Error('Invalid operation selection');
  let next=TimelineSchema.parse(base);
  for(let i=0;i<plan.ops.length;i++){
    if(!selection.includes(i))continue;
    try {
      const proposed=plan.ops[i];
      if(proposed.type==='ADD_CAPTION_LAYER' && proposed.trackId==='caption-1' && !next.tracks.some(t=>t.id===proposed.trackId))
        next=applyOperation(next,{type:'SET_CAPTIONS',clips:[]});
      const op=validateTimelineOp(proposed,next,assets.map(a=>a.id));
      const target='trackId' in op?op.trackId:undefined;
      if(target&&next.tracks.find(t=>t.id===target)?.locked)throw Error('Track is locked');
      next=execute(next,op,runId+'-'+i,assets,transcript);
      TimelineSchema.parse(next);
      for(const track of next.tracks)for(const clip of track.clips){
        if(clip.assetId){const asset=assets.find(a=>a.id===clip.assetId);if(!asset||clip.sourceEndMs>asset.durationMs+1)throw Error('Source range exceeds project media');}
      }
    }catch(error){throw new PlanOperationError(i,error instanceof Error?error.message:'Invalid operation');}
  }
  return next;
}
function execute(t:Timeline,op:TimelineOp,id:string,assets:PlannerAsset[],transcript:PlannerTranscript[]):Timeline {
  if(op.type==='ADD_CAPTION_LAYER'){
    const style=captionStyles.find(s=>s===op.styleId);
    if(!style||op.trackId!=='caption-1')throw Error('Unknown caption preset or layer');
    let line=0;
    const clips=t.tracks.find(track=>track.id==='video-1')?.clips.flatMap(clip=>{
      const words=transcript.filter(part=>part.assetId===clip.assetId).flatMap(part=>part.words);
      return captionLines(clip,words,style,()=>id+'-line-'+line++);
    });
    if(!clips?.length)throw Error('No transcribed words on V1');
    if(!op.wordSync)for(const clip of clips)delete clip.text!.wordTimings;
    return applyOperation(t,{type:'SET_CAPTIONS',clips});
  }
  if(op.type==='INSERT_BROLL'){
    const asset=assets.find(a=>a.id===op.assetId);
    if(!asset?.brollReady)throw Error('Choose project video with a ready proxy');
    return applyOperation(t,{type:'INSERT_STOCK',op,clipId:id+'-broll',assetDuration:asset.durationMs,name:'B-roll'});
  }
  if(op.type==='APPLY_LUT_FILTER'){
    if(!Object.hasOwn(gradeNames,op.filterId))throw Error('Unknown grade preset');
    const clips=t.tracks.filter(track=>track.type==='video'&&(!op.trackId||track.id===op.trackId))
      .flatMap(track=>track.clips).filter(clip=>!op.clipId||clip.id===op.clipId);
    if(!clips.length)throw Error('Choose a video clip or populated video track');
    return applyOperation(t,{type:'BATCH',operations:clips.map(clip=>({type:'GRADE_CLIP',clipId:clip.id,filter:{type:'preset',id:op.filterId,intensity:op.intensity}}))});
  }
  if(op.type==='SPLIT_CLIP')return applyOperation(t,{...op,rightId:id+'-right'});
  if(op.type==='TRIM_CLIP'||op.type==='DELETE_CLIP'||op.type==='MOVE_CLIP')return applyOperation(t,op);
  if(op.type!=='CUT_RANGE')throw Error('Unsupported operation');
  const clips=t.tracks.find(track=>track.id===op.trackId)!.clips.filter(c=>c.startMs<op.endMs&&c.endMs>op.startMs).sort((a,b)=>b.startMs-a.startMs);
  if(!clips.length)throw Error('Cut does not intersect a clip');
  let next=t;
  for(const [index,clip] of clips.entries()){
    const start=Math.max(clip.startMs,op.startMs),end=Math.min(clip.endMs,op.endMs);
    const edits:Edit[]=[];
    if(end<clip.endMs)edits.push({type:'SPLIT_CLIP',clipId:clip.id,atMs:end,rightId:id+'-'+index+'-tail'});
    let remove=clip.id;
    if(start>clip.startMs){remove=id+'-'+index+'-cut';edits.push({type:'SPLIT_CLIP',clipId:clip.id,atMs:start,rightId:remove});}
    edits.push({type:'DELETE_CLIP',clipId:remove});
    next=applyOperation(next,{type:'BATCH',operations:edits});
  }
  return next;
}
