import { z } from 'zod';
import { TextClipSchema, type Timeline } from './timeline.js';
const id = z.string().min(1), ms = z.number().finite().nonnegative(), unit = z.number().min(0).max(1);
export const TimelineOpSchema = z.discriminatedUnion('type', [
  z.object({type:z.literal('CUT_RANGE'),trackId:id,startMs:ms,endMs:ms,reason:z.string().optional()}).strict(),
  z.object({type:z.literal('SPLIT_CLIP'),clipId:id,atMs:ms}).strict(),
  z.object({type:z.literal('TRIM_CLIP'),clipId:id,newStartMs:ms.optional(),newEndMs:ms.optional()}).strict(),
  z.object({type:z.literal('DELETE_CLIP'),clipId:id}).strict(),
  z.object({type:z.literal('MOVE_CLIP'),clipId:id,toTrackId:id,toStartMs:ms}).strict(),
  z.object({type:z.literal('INSERT_BROLL'),trackId:id,atMs:ms,durationMs:z.number().positive(),assetId:id,sourceStartMs:ms,reason:z.string()}).strict(),
  z.object({type:z.literal('ADD_CAPTION_LAYER'),trackId:id,styleId:id,source:z.literal('transcript'),wordSync:z.boolean()}).strict(),
  z.object({type:z.literal('ADD_TEXT_CLIP'),trackId:id,startMs:ms,endMs:ms,text:TextClipSchema}).strict(),
  z.object({type:z.literal('APPLY_LUT_FILTER'),clipId:id.optional(),trackId:id.optional(),filterId:id,intensity:unit}).strict(),
  z.object({type:z.literal('DUCK_AUDIO'),trackId:id,startMs:ms,endMs:ms,duckTo:unit}).strict(),
  z.object({type:z.literal('SET_VOLUME'),clipId:id,volume:unit}).strict(),
  z.object({type:z.literal('SET_SPEED'),clipId:id,speed:z.number().finite().positive()}).strict(),
  z.object({type:z.literal('ADD_MUSIC'),trackId:id,assetId:id,startMs:ms,volume:unit,duckUnderSpeech:z.boolean()}).strict(),
  z.object({type:z.literal('REMOVE_SILENCE'),trackId:id,thresholdDb:z.number().finite(),minSilenceMs:z.number().positive(),paddingMs:ms}).strict(),
]).superRefine((op, ctx) => {
  if ('startMs' in op && 'endMs' in op && op.endMs <= op.startMs) ctx.addIssue({code:'custom',message:'Invalid time range'});
  if (op.type === 'TRIM_CLIP' && (op.newStartMs === undefined && op.newEndMs === undefined)) ctx.addIssue({code:'custom',message:'Trim requires a boundary'});
  if (op.type === 'TRIM_CLIP' && op.newStartMs !== undefined && op.newEndMs !== undefined && op.newEndMs <= op.newStartMs) ctx.addIssue({code:'custom',message:'Invalid trim range'});
  if (op.type === 'APPLY_LUT_FILTER' && Boolean(op.clipId) === Boolean(op.trackId)) ctx.addIssue({code:'custom',message:'Provide exactly one target'});
});
export type TimelineOp = z.infer<typeof TimelineOpSchema>;
export const AiEditRunSchema = z.object({
  id, projectId:id, prompt:z.string(), styleRef:z.string().optional(), ops:z.array(TimelineOpSchema),
  rationale:z.array(z.string()), confidence:unit, status:z.enum(['proposed','applied','partially-applied','rejected']),
  createdAt:z.string().datetime(),
}).strict();
export type AiEditRun = z.infer<typeof AiEditRunSchema>;

// Context checks are shared; operation application and transactional batches ship with editing.
export function validateTimelineOp(input: unknown, timeline: Timeline, assetIds: readonly string[]): TimelineOp {
  const op = TimelineOpSchema.parse(input);
  const clips = timeline.tracks.flatMap(t => t.clips);
  if ('clipId' in op && op.clipId && !clips.some(c => c.id === op.clipId)) throw new Error('Unknown clip');
  for (const key of ['trackId','toTrackId'] as const) {
    if (key in op) {
      const target = (op as Record<string, unknown>)[key];
      if (target && !timeline.tracks.some(t => t.id === target)) throw new Error('Unknown track');
    }
  }
  if ('assetId' in op && !assetIds.includes(op.assetId)) throw new Error('Asset is not in project');
  for (const key of ['startMs','endMs','atMs','newStartMs','newEndMs','toStartMs'] as const) {
    const time = (op as Record<string,unknown>)[key];
    if (typeof time === 'number' && time > timeline.durationMs) throw new Error('Time outside timeline');
  }
  if (op.type === 'SPLIT_CLIP') {
    const clip = clips.find(c => c.id === op.clipId)!;
    if (op.atMs <= clip.startMs || op.atMs >= clip.endMs) throw new Error('Split outside clip');
  }
  return op;
}

