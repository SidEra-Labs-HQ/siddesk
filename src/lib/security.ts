import type { Env } from "./env";

const enc = new TextEncoder();

export function randomToken(bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return base64url(b);
}

export function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(input: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

/** Short, readable reference like "K7Q-M2XP" for people to quote on the phone. */
export function newRef(): string {
  const b = new Uint8Array(7);
  crypto.getRandomValues(b);
  const chars = [...b].map((x) => REF_ALPHABET[x % REF_ALPHABET.length]).join("");
  return `${chars.slice(0, 3)}-${chars.slice(3)}`;
}

export function newId(): string {
  return crypto.randomUUID();
}

export async function ipHash(req: Request, env: Env): Promise<string> {
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "unknown";
  return (await sha256Hex(`${env.HASH_SALT ?? "siddesk-default-salt"}|${ip}`)).slice(0, 32);
}

/**
 * Sliding-window rate limit stored in D1. Returns true if the call is allowed (and records it).
 */
export async function rateLimit(env: Env, bucket: string, max: number, windowSeconds: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM hits WHERE bucket = ? AND created_at > ?")
    .bind(bucket, now - windowSeconds)
    .first<{ n: number }>();
  if ((row?.n ?? 0) >= max) return false;
  await env.DB.prepare("INSERT INTO hits (bucket, created_at) VALUES (?, ?)").bind(bucket, now).run();
  return true;
}

/**
 * Only fetch public http(s) sites. Workers can't reach private networks anyway, but refuse
 * obvious internal targets so the reader can't be pointed at them.
 */
export function isFetchableUrl(raw: string, allowLocal = false): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (u.username || u.password) return false;
  // Drop a trailing dot ("localhost." is localhost) and IPv6 brackets.
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  const local =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    host === "0.0.0.0" ||
    host === "::1";
  if (local) return allowLocal;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split(".").map(Number) as [number, number];
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || a === 0 || a >= 224) return false;
  }
  if (host.includes(":")) return false; // IPv6 literals: refuse rather than classify
  if (!host.includes(".")) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return allowLocal;
  return true;
}

export async function verifyTurnstile(env: Env, token: string | null, ip: string | null): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY) return true; // not configured
  if (!token) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET_KEY);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = (await r.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

/** POSTs to owner pages must come from our own origin (on top of SameSite=Strict cookies). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const self = new URL(req.url).origin;
  if (origin) return origin === self;
  const referer = req.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin === self;
    } catch {
      return false;
    }
  }
  return false;
}

export function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
