export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  AI?: Ai;
  AI_PROVIDER?: string;
  WORKERS_AI_MODEL?: string;
  GEMINI_MODEL?: string;
  GEMINI_API_KEY?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  HASH_SALT?: string;
  ALLOW_LOCAL_FETCH?: string;
  PUBLIC_NAME?: string;
}

export const VERSION = "1.0.0";
