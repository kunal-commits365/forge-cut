import { pgTable, uuid, text, integer, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import type { Timeline } from '@forgecut/shared';
export const projects = pgTable('projects', {
  id:uuid('id').primaryKey(), ownerId:text('owner_id').notNull(), workspaceId:text('workspace_id'),
  title:text('title').notNull(), aspectRatio:text('aspect_ratio').notNull(), fps:integer('fps').notNull(),
  status:text('status').notNull().default('active'), createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
  updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
}, t => [index('projects_owner_id_idx').on(t.ownerId)]);
export const timelineVersions = pgTable('timeline_versions', {
  id:uuid('id').primaryKey(), projectId:uuid('project_id').notNull().references(() => projects.id),
  versionNumber:integer('version_number').notNull(), timeline:jsonb('timeline').$type<Timeline>().notNull(),
  label:text('label').notNull(), source:text('source').notNull(), aiRunId:uuid('ai_run_id'),
  createdBy:text('created_by').notNull(), createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
}, t => [uniqueIndex('timeline_versions_project_version_idx').on(t.projectId,t.versionNumber)]);

