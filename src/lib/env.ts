/**
 * Central environment configuration. Only the server reads these values.
 * Never import this module from a client component.
 */

function get(name: string, fallback?: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    if (fallback !== undefined) return fallback;
    return "";
  }
  return value;
}

function bool(name: string, fallback = false): boolean {
  const value = process.env[name];
  if (value === undefined || value === "") return fallback;
  return value === "1" || value.toLowerCase() === "true";
}

function int(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const env = {
  nodeEnv: get("NODE_ENV", "development"),
  isProduction: get("NODE_ENV", "development") === "production",
  appUrl: get("APP_URL", "http://localhost:3000").replace(/\/$/, ""),
  authSecret: get("AUTH_SECRET", "development-only-insecure-secret-change-me"),
  encryptionKey: get("APP_ENCRYPTION_KEY", ""),
  databaseUrl: get(
    "DATABASE_URL",
    "postgres://mja:mja@127.0.0.1:5433/mja_studio",
  ),
  storageDir: get("STORAGE_DIR", "./storage"),
  maxUploadMb: int("MAX_UPLOAD_MB", 200),

  email: {
    delivery: get("EMAIL_DELIVERY", "log"),
    resendApiKey: get("RESEND_API_KEY"),
    from: get("EMAIL_FROM", "MJA Studio Pro <no-reply@example.com>"),
    requireVerification: bool("REQUIRE_EMAIL_VERIFICATION", false),
  },

  openai: {
    apiKey: get("OPENAI_API_KEY"),
    baseUrl: get("OPENAI_BASE_URL", "https://api.openai.com/v1").replace(/\/$/, ""),
    textModel: get("OPENAI_TEXT_MODEL", "gpt-4o-mini"),
    imageModel: get("OPENAI_IMAGE_MODEL", "gpt-image-1"),
    ttsModel: get("OPENAI_TTS_MODEL", "gpt-4o-mini-tts"),
    ttsVoice: get("OPENAI_TTS_VOICE", "alloy"),
    transcribeModel: get("OPENAI_TRANSCRIBE_MODEL", "whisper-1"),
  },

  mjaServer: {
    baseUrl: get("MJA_SERVER_BASE_URL", "").replace(/\/$/, ""),
    apiKey: get("MJA_SERVER_API_KEY", ""),
    textModel: get("MJA_SERVER_TEXT_MODEL", "claude-3-freecc-no-thinking/gemini/models/gemini-3-flash-preview"),
  },

  replicate: {
    apiToken: get("REPLICATE_API_TOKEN"),
    musicModel: get("REPLICATE_MUSIC_MODEL"),
    videoModel: get("REPLICATE_VIDEO_MODEL"),
  },

  stability: {
    apiKey: get("STABILITY_API_KEY"),
    imageModel: get("STABILITY_IMAGE_MODEL", "core"),
  },

  // Billing removed - platform is free to users.

  google: {
    clientId: get("GOOGLE_CLIENT_ID"),
    clientSecret: get("GOOGLE_CLIENT_SECRET"),
  },
  github: {
    clientId: get("GITHUB_CLIENT_ID"),
    clientSecret: get("GITHUB_CLIENT_SECRET"),
  },
  youtube: {
    clientId: get("YOUTUBE_CLIENT_ID"),
    clientSecret: get("YOUTUBE_CLIENT_SECRET"),
    redirectUri: get(
      "YOUTUBE_REDIRECT_URI",
      `${get("APP_URL", "http://localhost:3000").replace(/\/$/, "")}/api/channels/youtube/callback`,
    ),
  },

  worker: {
    pollMs: int("WORKER_POLL_MS", 2000),
    concurrency: int("WORKER_CONCURRENCY", 2),
    jobTimeoutMs: int("JOB_TIMEOUT_MS", 900_000),
  },

  adminEmails: get("ADMIN_EMAILS")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
};

if (env.isProduction && env.authSecret.startsWith("development-only")) {
  throw new Error("AUTH_SECRET must be set in production.");
}

if (env.isProduction && !env.encryptionKey) {
  throw new Error("APP_ENCRYPTION_KEY must be set in production.");
}
