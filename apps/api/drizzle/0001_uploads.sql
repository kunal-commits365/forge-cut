CREATE TABLE assets (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), owner_id text NOT NULL,
 request_id uuid NOT NULL, filename text NOT NULL, mime text NOT NULL, size_bytes bigint NOT NULL,
 original_key text NOT NULL, upload_id text NOT NULL, status text NOT NULL DEFAULT 'uploading',
 checksum_expected text, checksum text, error text, duration_ms integer, width integer, height integer,
 fps real, codec text, has_audio boolean, proxy_key text, poster_key text, sprite_key text, waveform_key text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT assets_owner_request_unique UNIQUE(owner_id, request_id)
);
--> statement-breakpoint
CREATE INDEX assets_project_idx ON assets(project_id);
--> statement-breakpoint
CREATE INDEX assets_ingest_outbox_idx ON assets(status);

