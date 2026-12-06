CREATE TABLE media_indexes (asset_id uuid PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'queued', stage text NOT NULL DEFAULT 'Queued', pct integer NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE index_segments (asset_id uuid NOT NULL REFERENCES media_indexes(asset_id) ON DELETE CASCADE, segment integer NOT NULL, payload jsonb NOT NULL, PRIMARY KEY(asset_id, segment));
--> statement-breakpoint
CREATE TABLE media_exports (id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE, version_id uuid NOT NULL REFERENCES timeline_versions(id), snapshot jsonb NOT NULL, status text NOT NULL DEFAULT 'queued', stage text NOT NULL DEFAULT 'Queued', pct integer NOT NULL DEFAULT 0, object_key text, created_at timestamptz NOT NULL DEFAULT now());
