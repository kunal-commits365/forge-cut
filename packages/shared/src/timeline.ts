import { z } from 'zod';
const ms = z.number().finite().nonnegative();
const unit = z.number().min(0).max(1);
export const TrackTypeSchema = z.enum(['video', 'audio', 'caption', 'overlay', 'music']);
export const WordTimingSchema = z.object({ word: z.string(), startMs: ms, endMs: ms }).strict().refine(v => v.endMs >= v.startMs, 'Invalid word range');
export const TextClipSchema = z.object({
  text: z.string(), styleId: z.string(), fontFamily: z.string(), fontSize: z.number().positive(),
  fontWeight: z.number().int().positive(), color: z.string(), highlightColor: z.string().optional(),
  position: z.enum(['bottom','center','top']), wordTimings: z.array(WordTimingSchema).optional(),
  animation: z.enum(['pop','fade','slide-up','none']).optional(),
}).strict();
export const FilterSchema = z.object({ type: z.enum(['lut','preset']), id: z.string(), intensity: unit }).strict();
export const TransitionSchema = z.object({ type: z.enum(['fade','cross-dissolve','wipe','none']), durationMs: ms }).strict();
export const ClipSchema = z.object({
  id: z.string().min(1), trackId: z.string().min(1), assetId: z.string().nullable(), name: z.string(),
  startMs: ms, endMs: ms, sourceStartMs: ms, sourceEndMs: ms, speed: z.number().finite().positive(),
  speech: z.array(z.object({startMs:ms,endMs:ms}).strict().refine(v=>v.endMs>v.startMs)).optional(),
  volume: unit, opacity: unit,
  transform: z.object({ x: z.number().finite(), y: z.number().finite(), scale: z.number().positive(), rotation: z.number().finite() }).strict().optional(),
  filter: FilterSchema.optional(), transitionIn: TransitionSchema.optional(), transitionOut: TransitionSchema.optional(),
  kind: z.enum(['video','audio','text','image','shape']), text: TextClipSchema.optional(),
  origin: z.enum(['upload','ai','user','generated']), aiOpId: z.string().optional(),
}).strict().superRefine((v, ctx) => {
  if (v.endMs <= v.startMs || v.sourceEndMs < v.sourceStartMs) ctx.addIssue({code:'custom', message:'Invalid clip range'});
  if ((v.kind === 'text') !== (v.text !== undefined)) ctx.addIssue({code:'custom', message:'Text payload must match kind'});
});
export const TrackSchema = z.object({
  id: z.string().min(1), type: TrackTypeSchema, name: z.string(), order: z.number().int(),
  locked: z.boolean(), muted: z.boolean(), visible: z.boolean(), clips: z.array(ClipSchema),
}).strict();
export const TimelineSchema = z.object({
  id: z.string().min(1), version: z.number().int().nonnegative(), name: z.string(), durationMs: ms,
  fps: z.union([z.literal(30),z.literal(60)]), width: z.number().int().positive(), height: z.number().int().positive(),
  duckMusic:z.boolean().optional(), normalizeLoudness:z.boolean().optional(),
  aspectRatio: z.enum(['9:16','16:9','1:1']), tracks: z.array(TrackSchema),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict().superRefine((v, ctx) => {
  const ids = new Set<string>();
  let duration = 0;
  for (const t of v.tracks) {
    if (ids.has(t.id)) ctx.addIssue({code:'custom',message:'Duplicate track ID'});
    ids.add(t.id);
    for (const c of t.clips) {
      if (ids.has(c.id) || c.trackId !== t.id) ctx.addIssue({code:'custom',message:'Invalid clip identity or track'});
      ids.add(c.id); duration = Math.max(duration,c.endMs);
    }
  }
  if (duration !== v.durationMs) ctx.addIssue({code:'custom', message:'durationMs must equal maximum clip end'});
});
export const TimelineVersionSchema = z.object({
  id:z.string(), projectId:z.string(), timelineId:z.string(), versionNumber:z.number().int().nonnegative(),
  timeline:TimelineSchema, label:z.string(), source:z.enum(['user','ai','system']), aiRunId:z.string().optional(),
  createdAt:z.string().datetime(), createdBy:z.string(),
}).strict();
export type TrackType = z.infer<typeof TrackTypeSchema>;
export type WordTiming = z.infer<typeof WordTimingSchema>;
export type TextClip = z.infer<typeof TextClipSchema>;
export type Filter = z.infer<typeof FilterSchema>;
export type Transition = z.infer<typeof TransitionSchema>;
export type Clip = z.infer<typeof ClipSchema>;
export type Track = z.infer<typeof TrackSchema>;
export type Timeline = z.infer<typeof TimelineSchema>;
export type TimelineVersion = z.infer<typeof TimelineVersionSchema>;

