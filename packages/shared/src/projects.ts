import { z } from 'zod';
import { TimelineSchema, type Timeline } from './timeline.js';
export const CreateProjectSchema = z.object({
  title:z.string().trim().min(1).max(120),
  aspectRatio:z.enum(['9:16','16:9','1:1']).default('9:16'),
  fps:z.union([z.literal(30),z.literal(60)]).default(30),
}).strict();
export type CreateProject = z.infer<typeof CreateProjectSchema>;
export function createEmptyTimeline(id: string, input: CreateProject, now = new Date().toISOString()): Timeline {
  const [width,height] = input.aspectRatio === '9:16' ? [1080,1920] : input.aspectRatio === '16:9' ? [1920,1080] : [1080,1080];
  return TimelineSchema.parse({id,version:1,name:input.title,durationMs:0,fps:input.fps,width,height,
    aspectRatio:input.aspectRatio,tracks:[],createdAt:now,updatedAt:now});
}
export const ProjectSchema = z.object({
  id:z.string().uuid(), title:z.string(), timeline:TimelineSchema,
});
export type Project = z.infer<typeof ProjectSchema>;

