CREATE TABLE projects (
  id uuid PRIMARY KEY, owner_id text NOT NULL, workspace_id text,
  title text NOT NULL, aspect_ratio text NOT NULL, fps integer NOT NULL,
  status text NOT NULL DEFAULT 'active', created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX projects_owner_id_idx ON projects(owner_id);
--> statement-breakpoint
CREATE TABLE timeline_versions (
  id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id),
  version_number integer NOT NULL, timeline jsonb NOT NULL, label text NOT NULL,
  source text NOT NULL, ai_run_id uuid, created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX timeline_versions_project_version_idx ON timeline_versions(project_id,version_number);

