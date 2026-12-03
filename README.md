# MJA Studio Pro

An AI creative studio: AI video/music/image generation, browser video editing, AI clipping, animation/story studios, automations, and YouTube publishing — free to users, with support for user-linked AI providers.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS 4
- PostgreSQL + Drizzle ORM (`pg`)
- DB-backed job queue + background worker (`tsx`)
- FFmpeg for render/export/analyze jobs
- Vitest for tests

## Features

- Email/password + Google/GitHub OAuth login
- Projects, assets, private media storage with signed URLs
- Per-user media storage in a private GitHub repository on the user's own account
- AI studios: video, music, image, animation, story, editor, clipper
- AI text/image/speech/transcription/music/video job pipeline
- Browser video editor and render/export/clip jobs via FFmpeg
- Automations with persistent scheduler and idempotency
- YouTube OAuth + scheduled/upload publishing
- User-linked AI keys (Google Gemini / GitHub Models / OpenAI-compatible)
- Admin area, audit logs, DB-backed rate limits
- Free model: no Paystack, no credit gating

## Quick start

### 1) Prerequisites

- Node.js + `pnpm`
- PostgreSQL
- FFmpeg and ffprobe on `PATH`
- Optional: a local OpenAI-compatible `mja-server`

### 2) Configure

```bash
cp .env.example .env.local
```

Fill in `.env.local`. Minimum:

```env
APP_URL=http://localhost:3000
AUTH_SECRET=<random-64-char-string>
APP_ENCRYPTION_KEY=<32-byte-base64-key>
DATABASE_URL=postgres://USER:PASSWORD@127.0.0.1:5432/mja_studio
```

Generate a 32-byte base64 key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 3) Database

```sql
CREATE USER mja WITH PASSWORD 'mja';
CREATE DATABASE mja_studio OWNER mja;
```

Then:

```bash
pnpm install
pnpm run db:migrate
pnpm run db:seed   # optional
```

### 4) Run

Web app:

```bash
pnpm run dev
# or: pnpm run build && pnpm start
```

The `build` script uses `next build --webpack`. Turbopack can fail with `Invalid symlink: Invalid argument (os error 22)` in some sandboxed/container filesystems; webpack avoids that.

Worker (required for AI/render/automation jobs):

```bash
pnpm run worker
```

Open `http://localhost:3000`.

## Environment variables

See `.env.example` for the full contract. Main groups:

- Core: `APP_URL`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, `DATABASE_URL`, `STORAGE_DIR`, `MAX_UPLOAD_MB`
- Email: `EMAIL_DELIVERY`, `RESEND_API_KEY`, `EMAIL_FROM`, `REQUIRE_EMAIL_VERIFICATION`
- AI providers: `MJA_SERVER_*`, `OPENAI_*`, `REPLICATE_*`, `STABILITY_*`
- OAuth login: `GOOGLE_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET`
- YouTube: `YOUTUBE_CLIENT_ID/SECRET`, `YOUTUBE_REDIRECT_URI`
- Worker: `WORKER_POLL_MS`, `WORKER_CONCURRENCY`, `JOB_TIMEOUT_MS`
- Admin: `ADMIN_EMAILS`

> **Never commit `.env.local`.** It is gitignored. `.env.example` contains placeholders only.

## AI providers

Provider resolution (`src/lib/providers/`):

1. Explicit `provider` on a job, if specified.
2. For text: the user-linked AI key (`resolveProviderForUser`).
   - Google OAuth login prefers a `google_gemini` key.
   - GitHub OAuth login prefers a `github_models` key.
   - Otherwise the user’s default linked key.
3. System providers: `mja_server` first when configured, then OpenAI/Stability/Replicate.

Users can add keys via **Settings → AI Providers** or:

```http
POST /api/settings/ai-providers
Content-Type: application/json

{
  "kind": "google_gemini",
  "apiKey": "YOUR_KEY",
  "baseUrl": "https://generativelanguage.googleapis.com/v1beta/openai",
  "textModel": "gemini-2.0-flash",
  "isDefault": true
}
```

Keys are encrypted at rest with `APP_ENCRYPTION_KEY` and never returned by the API.

### Local testing with mja-server

`mja-server` must expose an OpenAI-compatible `/v1/chat/completions` endpoint:

```env
MJA_SERVER_BASE_URL=http://127.0.0.1:8083/v1
MJA_SERVER_API_KEY=
MJA_SERVER_TEXT_MODEL=claude-3-freecc-no-thinking/gemini/models/gemini-3-flash-preview
```

## Media storage on the user's GitHub

MJA Studio Pro is free, so media can live on each user's own GitHub account:

1. The user signs in with GitHub, or connects GitHub in **Settings → Media storage**.
2. The app requests the GitHub `repo` scope and stores the OAuth token encrypted with `APP_ENCRYPTION_KEY`.
3. On the first upload or job result, the app creates a **private** repo named `mja-studio-media-<user>` on that user's account.
4. Generated images, audio, video, renders, clips, and uploads are committed to that repo (one commit per asset).
5. The app proxies private reads through `/api/media/...` with the existing signed URLs.

Fallbacks and limits:

- GitHub's contents API caps files at 100 MB; MJA caps GitHub storage at **70 MB** (base64 request overhead). Larger files stay on server storage and are marked in asset metadata.
- If GitHub is not connected, storage stays local (`STORAGE_DIR`).
- GitHub is not a CDN. For heavy production traffic, use object storage (S3/R2) instead.

### OAuth app callbacks

Create OAuth apps and set these callback URLs:

- Google: `${APP_URL}/api/auth/oauth/google/callback`
- GitHub: `${APP_URL}/api/auth/oauth/github/callback`

GitHub requests `repo read:user user:email` so it can create the private media repo. Google requests `openid email profile` for login only.

## Jobs and worker

- Jobs are stored in `generation_jobs` and processed by `src/worker.ts`.
- Enqueue: `POST /api/ai/*` and `/api/render/*`; inspect/cancel via `/api/jobs`.
- Idempotency via unique `idempotencyKey`.
- Retries with backoff for retryable provider/job errors.
- Free mode: jobs don’t charge/refund credits.

## Architecture

- `src/app/` — routes/pages and API handlers
- `src/lib/auth/` — sessions, users, OAuth
- `src/lib/db/` — Drizzle schema, migrations, seed
- `src/lib/jobs/` — queue, handlers
- `src/lib/providers/` — AI provider adapters and resolution
- `src/lib/media/` — FFmpeg helpers
- `src/lib/storage/` — private object storage + signed URLs
- `src/worker.ts` — queue/automation/scheduler worker

## Security notes

- Session cookie is HTTP-only and stores only a token; DB stores its SHA-256 hash.
- Passwords use scrypt with timing-safe verification.
- OAuth tokens / user AI keys are encrypted with AES-256-GCM.
- Media is private and served via expiring HMAC-signed URLs.
- Server owns all provider/model choices and validates inputs with Zod.
- Provider failures are reported honestly; no simulated success.

## Scripts

```bash
pnpm run dev          # dev server
pnpm run build        # production build
pnpm start            # production server
pnpm run worker       # background worker
pnpm run db:migrate   # apply schema
pnpm run db:seed      # seed defaults
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Known limitations

- User-linked AI keys currently cover text generation; image/music/video/speech/transcription use system providers.
- Legacy subscription/credit tables remain but do not gate jobs.
- YouTube, email delivery, and full FFmpeg render flows require real credentials/environment verification.
- `mja-server` success depends on its upstream provider quota/model availability.
- GitHub media storage is capped at 70 MB per file and each read goes through the GitHub API; it is not a CDN.
- Users who registered by email must connect GitHub in Settings before their media is stored on GitHub.
