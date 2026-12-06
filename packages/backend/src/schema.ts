import { pgTable, uuid, text, integer, timestamp, jsonb, index, uniqueIndex, bigint, real, boolean } from 'drizzle-orm/pg-core';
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

export const assets=pgTable('assets',{
  id:uuid('id').primaryKey(),projectId:uuid('project_id').notNull().references(()=>projects.id),ownerId:text('owner_id').notNull(),
  requestId:uuid('request_id').notNull(),filename:text('filename').notNull(),mime:text('mime').notNull(),
  sizeBytes:bigint('size_bytes',{mode:'number'}).notNull(),originalKey:text('original_key').notNull(),uploadId:text('upload_id').notNull(),
  status:text('status').notNull().default('uploading'),checksumExpected:text('checksum_expected'),checksum:text('checksum'),error:text('error'),
  durationMs:integer('duration_ms'),width:integer('width'),height:integer('height'),fps:real('fps'),codec:text('codec'),hasAudio:boolean('has_audio'),
  proxyKey:text('proxy_key'),posterKey:text('poster_key'),spriteKey:text('sprite_key'),waveformKey:text('waveform_key'),
  createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
},t=>[index('assets_project_idx').on(t.projectId),index('assets_ingest_outbox_idx').on(t.status),uniqueIndex('assets_owner_request_unique').on(t.ownerId,t.requestId)]);

