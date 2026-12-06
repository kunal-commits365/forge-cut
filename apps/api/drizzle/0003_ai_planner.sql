CREATE TABLE ai_runs (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 owner_id text NOT NULL, prompt text NOT NULL, style_ref text,
 base_version integer NOT NULL, snapshot jsonb NOT NULL,
 status text NOT NULL DEFAULT 'queued', stage text NOT NULL DEFAULT 'Queued',
 plan jsonb, attempts integer NOT NULL DEFAULT 0,
 accepted jsonb, applied_version_id uuid REFERENCES timeline_versions(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX ai_runs_one_active ON ai_runs(project_id) WHERE status IN ('queued','running');
