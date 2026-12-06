# ForgeCut

Foundation monorepo for the non-destructive video editor.

See [the master specification](docs/00-MASTER.md) and [foundation setup and scope](docs/06-FOUNDATIONS.md).

Quick start (after configuring Clerk in the root .env):

```sh
docker compose up -d
pnpm install
pnpm db:migrate
pnpm dev
```

Web: http://localhost:3000. API: http://localhost:4000/health.

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```


Upload and ingest setup: [docs/07-UPLOAD-INGEST.md](docs/07-UPLOAD-INGEST.md). After installation and migration, run pnpm storage:setup before pnpm dev.

