import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import * as schema from "@/lib/db/schema";

export async function runMigrations() {
  // Simple idempotent schema push using drizzle's SQL via raw DDL.
  // For production, use drizzle-kit generate + migrate. This ensures the app
  // can bootstrap in environments where drizzle-kit migrate isn't pre-run.
  const statements: string[] = [
    `CREATE EXTENSION IF NOT EXISTS pgcrypto`,
    `CREATE TABLE IF NOT EXISTS users (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      email text NOT NULL, password_hash text, name text NOT NULL, avatar_url text,
      role text NOT NULL DEFAULT 'user',
      email_verified_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email)`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash text NOT NULL, expires_at timestamptz NOT NULL, ip text, user_agent text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_unique ON sessions(token_hash)`,
    `CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)`,
    `CREATE TABLE IF NOT EXISTS auth_tokens (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type text NOT NULL, token_hash text NOT NULL, expires_at timestamptz NOT NULL,
      used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS auth_tokens_hash_idx ON auth_tokens(token_hash)`,
    `CREATE TABLE IF NOT EXISTS oauth_accounts (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider text NOT NULL, provider_account_id text NOT NULL,
      account_login text, access_token_enc text, refresh_token_enc text, scope text,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `ALTER TABLE oauth_accounts ADD COLUMN IF NOT EXISTS account_login text`,
    `ALTER TABLE oauth_accounts ADD COLUMN IF NOT EXISTS access_token_enc text`,
    `ALTER TABLE oauth_accounts ADD COLUMN IF NOT EXISTS refresh_token_enc text`,
    `ALTER TABLE oauth_accounts ADD COLUMN IF NOT EXISTS scope text`,
    `ALTER TABLE oauth_accounts ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb`,
    `ALTER TABLE oauth_accounts ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`,
    `CREATE UNIQUE INDEX IF NOT EXISTS oauth_provider_account_unique ON oauth_accounts(provider, provider_account_id)`,
    `CREATE INDEX IF NOT EXISTS oauth_user_provider_idx ON oauth_accounts(user_id, provider)`,
    `CREATE TABLE IF NOT EXISTS user_ai_providers (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind text NOT NULL, label text NOT NULL, api_key_enc text NOT NULL,
      base_url text, text_model text, is_default boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS user_ai_providers_user_idx ON user_ai_providers(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS user_ai_providers_user_kind_unique ON user_ai_providers(user_id, kind)`,
    `CREATE TABLE IF NOT EXISTS projects (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title text NOT NULL, description text, kind text NOT NULL,
      status text NOT NULL DEFAULT 'draft',
      settings jsonb NOT NULL DEFAULT '{}'::jsonb,
      thumbnail_asset_id uuid,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), last_opened_at timestamptz
    )`,
    `CREATE INDEX IF NOT EXISTS projects_user_idx ON projects(user_id)`,
    `CREATE TABLE IF NOT EXISTS project_versions (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label text, snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS assets (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
      kind text NOT NULL, name text NOT NULL, mime_type text NOT NULL,
      size bigint NOT NULL DEFAULT 0, storage_key text NOT NULL,
      source text NOT NULL DEFAULT 'upload', provider text,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS assets_user_idx ON assets(user_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS assets_project_idx ON assets(project_id)`,
    `CREATE TABLE IF NOT EXISTS generation_jobs (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
      kind text NOT NULL, provider text,
      status text NOT NULL DEFAULT 'queued',
      progress integer NOT NULL DEFAULT 0,
      input jsonb NOT NULL DEFAULT '{}'::jsonb, output jsonb,
      result_asset_id uuid, error text, error_code text,
      attempts integer NOT NULL DEFAULT 0, max_attempts integer NOT NULL DEFAULT 2,
      locked_by text, locked_at timestamptz, run_at timestamptz NOT NULL DEFAULT now(),
      started_at timestamptz, finished_at timestamptz, idempotency_key text,
      credits_cost integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS jobs_status_idx ON generation_jobs(status, run_at)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS jobs_idempotency_unique ON generation_jobs(idempotency_key)`,
    `CREATE TABLE IF NOT EXISTS plans (
      id text PRIMARY KEY, name text NOT NULL, description text,
      price_cents integer NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'USD',
      interval text NOT NULL DEFAULT 'month', monthly_credits integer NOT NULL DEFAULT 0,
      features jsonb NOT NULL DEFAULT '[]'::jsonb, is_active boolean NOT NULL DEFAULT true,
      is_default boolean NOT NULL DEFAULT false, sort_order integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS subscriptions (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id text NOT NULL REFERENCES plans(id),
      status text NOT NULL DEFAULT 'active', provider text, provider_ref text,
      credits_balance integer NOT NULL DEFAULT 0,
      current_period_end timestamptz, cancel_at_period_end boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_user_unique ON subscriptions(user_id)`,
    `CREATE TABLE IF NOT EXISTS payments (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id text, provider text NOT NULL DEFAULT 'none', provider_ref text NOT NULL,
      amount_cents integer NOT NULL, currency text NOT NULL DEFAULT 'USD',
      status text NOT NULL DEFAULT 'pending', metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_ref_unique ON payments(provider, provider_ref)`,
    `CREATE TABLE IF NOT EXISTS credit_transactions (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount integer NOT NULL, type text NOT NULL, description text NOT NULL,
      job_id uuid, payment_id uuid, balance_after integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS credit_tx_user_idx ON credit_transactions(user_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS usage_records (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider text NOT NULL, operation text NOT NULL, units integer NOT NULL DEFAULT 1,
      cost_cents integer NOT NULL DEFAULT 0, job_id uuid,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS social_accounts (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider text NOT NULL, provider_account_id text NOT NULL, name text NOT NULL,
      avatar_url text, access_token_enc text NOT NULL, refresh_token_enc text,
      token_expires_at timestamptz, scopes text, status text NOT NULL DEFAULT 'active',
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS social_account_unique ON social_accounts(user_id, provider, provider_account_id)`,
    `CREATE TABLE IF NOT EXISTS automations (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name text NOT NULL, category text NOT NULL, instructions text NOT NULL, topics text,
      style text NOT NULL DEFAULT 'cinematic', voice text NOT NULL DEFAULT 'alloy',
      language text NOT NULL DEFAULT 'English', aspect_ratio text NOT NULL DEFAULT '9:16',
      destination text NOT NULL DEFAULT 'none', social_account_id uuid,
      interval_minutes integer NOT NULL DEFAULT 1440,
      auto_publish boolean NOT NULL DEFAULT false, require_approval boolean NOT NULL DEFAULT true,
      status text NOT NULL DEFAULT 'active', next_run_at timestamptz, last_run_at timestamptz,
      failure_count integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS automations_due_idx ON automations(status, next_run_at)`,
    `CREATE TABLE IF NOT EXISTS automation_runs (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      automation_id uuid NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id uuid, project_id uuid, status text NOT NULL DEFAULT 'queued',
      scheduled_for timestamptz NOT NULL, started_at timestamptz, finished_at timestamptz,
      output jsonb, error text, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS automation_runs_unique ON automation_runs(automation_id, scheduled_for)`,
    `CREATE TABLE IF NOT EXISTS scheduled_publishes (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
      asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      social_account_id uuid NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
      title text NOT NULL, description text, privacy text NOT NULL DEFAULT 'private',
      scheduled_for timestamptz NOT NULL, status text NOT NULL DEFAULT 'scheduled',
      attempts integer NOT NULL DEFAULT 0, provider_video_id text, error text, idempotency_key text,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS scheduled_publishes_due_idx ON scheduled_publishes(status, scheduled_for)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS scheduled_publishes_idempotency_unique ON scheduled_publishes(idempotency_key)`,
    `CREATE TABLE IF NOT EXISTS admin_settings (
      key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id uuid PRIMARY KEY DEFAULT (md5(random()::text || clock_timestamp()::text)::uuid),
      user_id uuid REFERENCES users(id) ON DELETE SET NULL,
      action text NOT NULL, detail jsonb, ip text, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS rate_limit_buckets (
      key text NOT NULL, window_start timestamptz NOT NULL, count integer NOT NULL DEFAULT 0,
      PRIMARY KEY (key, window_start)
    )`,
  ];

  for (const statement of statements) {
    try {
      await db.execute(sql.raw(statement));
    } catch (err: any) {
      if (statement.includes("CREATE EXTENSION")) {
        console.warn("Skipping extension:", err?.message ?? err);
        continue;
      }
      throw err;
    }
  }
  void schema;
}
