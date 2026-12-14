import type { Env } from "./env";
import { normaliseProfile, type Profile } from "./profile";
import { newId, newRef, randomToken, sha256Hex } from "./security";

export interface Desk {
  id: string;
  slug: string;
  status: "draft" | "live";
  profile: Profile;
  adminTokenHash: string;
  ownerEmail: string | null;
  sourceUrl: string | null;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
}

export type RequestKind = "booking" | "quote" | "message";
export type Channel = "page" | "webmcp" | "mcp" | "api";
export type RequestStatus = "new" | "replied" | "closed" | "spam";
export type Priority = "urgent" | "normal" | "low";

export interface DeskRequest {
  id: string;
  deskId: string;
  ref: string;
  kind: RequestKind;
  channel: Channel;
  name: string;
  contact: string;
  service: string | null;
  preferredTime: string | null;
  location: string | null;
  message: string | null;
  status: RequestStatus;
  priority: Priority;
  triageNote: string | null;
  ownerNote: string | null;
  createdAt: number;
  updatedAt: number;
}

const RESERVED = new Set([
  "admin", "api", "assets", "about", "privacy", "new", "create", "manage", "login", "b", "w", "mcp", "demo",
  "static", "www", "help", "support", "siddesk", "sidera", "terms", "health", "status", "docs",
]);

export function slugify(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return s.length >= 3 ? s : "";
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?$/.test(slug) && !RESERVED.has(slug);
}

function rowToDesk(r: any): Desk {
  let profile: Profile;
  try {
    profile = normaliseProfile(JSON.parse(r.profile_json));
  } catch {
    profile = normaliseProfile({});
  }
  return {
    id: r.id,
    slug: r.slug,
    status: r.status,
    profile,
    adminTokenHash: r.admin_token_hash,
    ownerEmail: r.owner_email,
    sourceUrl: r.source_url,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
  };
}

function rowToRequest(r: any): DeskRequest {
  return {
    id: r.id,
    deskId: r.desk_id,
    ref: r.ref,
    kind: r.kind,
    channel: r.channel,
    name: r.name,
    contact: r.contact,
    service: r.service,
    preferredTime: r.preferred_time,
    location: r.location,
    message: r.message,
    status: r.status,
    priority: r.priority,
    triageNote: r.triage_note,
    ownerNote: r.owner_note,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const now = () => Math.floor(Date.now() / 1000);

export async function getDeskBySlug(env: Env, slug: string): Promise<Desk | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const r = await env.DB.prepare("SELECT * FROM desks WHERE slug = ?").bind(slug).first();
  return r ? rowToDesk(r) : null;
}

async function freeSlug(env: Env, wanted: string): Promise<string> {
  const base = isValidSlug(wanted) ? wanted : "desk";
  for (let i = 0; i < 6; i++) {
    const suffix = newId().replace(/-/g, "").slice(0, 4);
    const candidate = i === 0 && base !== "desk" ? base : `${base.slice(0, 50)}-${suffix}`;
    if (!isValidSlug(candidate)) continue;
    const taken = await env.DB.prepare("SELECT 1 FROM desks WHERE slug = ?").bind(candidate).first();
    if (!taken) return candidate;
  }
  return `desk-${newId().slice(0, 8)}`;
}

export async function createDesk(
  env: Env,
  profile: Profile,
  opts: { ownerEmail?: string | null; sourceUrl?: string | null },
): Promise<{ desk: Desk; token: string }> {
  const token = randomToken(32);
  const slug = await freeSlug(env, slugify(profile.name));
  const t = now();
  const id = newId();
  await env.DB.prepare(
    `INSERT INTO desks (id, slug, status, profile_json, admin_token_hash, owner_email, source_url, created_at, updated_at)
     VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, slug, JSON.stringify(profile), await sha256Hex(token), opts.ownerEmail ?? null, opts.sourceUrl ?? null, t, t)
    .run();
  const desk = await getDeskBySlug(env, slug);
  if (!desk) throw new Error("desk insert failed");
  return { desk, token };
}

export async function saveProfile(env: Env, desk: Desk, profile: Profile): Promise<void> {
  await env.DB.prepare("UPDATE desks SET profile_json = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(profile), now(), desk.id)
    .run();
}

export async function setStatus(env: Env, desk: Desk, status: "draft" | "live"): Promise<void> {
  await env.DB.prepare(
    "UPDATE desks SET status = ?, updated_at = ?, published_at = CASE WHEN ? = 'live' THEN COALESCE(published_at, ?) ELSE published_at END WHERE id = ?",
  )
    .bind(status, now(), status, now(), desk.id)
    .run();
}

export async function setOwnerEmail(env: Env, desk: Desk, email: string | null): Promise<void> {
  await env.DB.prepare("UPDATE desks SET owner_email = ?, updated_at = ? WHERE id = ?").bind(email, now(), desk.id).run();
}

export async function rotateToken(env: Env, desk: Desk): Promise<string> {
  const token = randomToken(32);
  await env.DB.prepare("UPDATE desks SET admin_token_hash = ?, updated_at = ? WHERE id = ?")
    .bind(await sha256Hex(token), now(), desk.id)
    .run();
  return token;
}

export async function deleteDesk(env: Env, desk: Desk): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM requests WHERE desk_id = ?").bind(desk.id),
    env.DB.prepare("DELETE FROM desks WHERE id = ?").bind(desk.id),
  ]);
}

export interface NewRequest {
  kind: RequestKind;
  channel: Channel;
  name: string;
  contact: string;
  service?: string;
  preferredTime?: string;
  location?: string;
  message?: string;
  priority: Priority;
  status: RequestStatus;
  triageNote?: string;
  ipHash?: string;
}

export async function insertRequest(env: Env, desk: Desk, r: NewRequest): Promise<DeskRequest> {
  const t = now();
  const id = newId();
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = newRef();
    try {
      await env.DB.prepare(
        `INSERT INTO requests (id, desk_id, ref, kind, channel, name, contact, service, preferred_time, location, message,
                               status, priority, triage_note, ip_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          id, desk.id, ref, r.kind, r.channel, r.name, r.contact, r.service || null, r.preferredTime || null,
          r.location || null, r.message || null, r.status, r.priority, r.triageNote || null, r.ipHash || null, t, t,
        )
        .run();
      const row = await env.DB.prepare("SELECT * FROM requests WHERE id = ?").bind(id).first();
      return rowToRequest(row);
    } catch (e) {
      if (!String(e).includes("UNIQUE") || attempt === 2) throw e;
    }
  }
  throw new Error("unreachable");
}

export async function listRequests(
  env: Env,
  desk: Desk,
  filter: "open" | "all" | "spam" = "open",
  limit = 200,
): Promise<DeskRequest[]> {
  const where =
    filter === "open" ? "AND status IN ('new', 'replied')" : filter === "spam" ? "AND status = 'spam'" : "AND status != 'spam'";
  const { results } = await env.DB.prepare(
    `SELECT * FROM requests WHERE desk_id = ? ${where}
     ORDER BY CASE status WHEN 'new' THEN 0 ELSE 1 END, CASE priority WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at DESC
     LIMIT ?`,
  )
    .bind(desk.id, limit)
    .all();
  return results.map(rowToRequest);
}

export async function countNew(env: Env, desk: Desk): Promise<number> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM requests WHERE desk_id = ? AND status = 'new'").bind(desk.id).first<{ n: number }>();
  return r?.n ?? 0;
}

export async function getRequestByRef(env: Env, desk: Desk, ref: string): Promise<DeskRequest | null> {
  const clean = ref.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 7) return null;
  const formatted = `${clean.slice(0, 3)}-${clean.slice(3)}`;
  const r = await env.DB.prepare("SELECT * FROM requests WHERE desk_id = ? AND ref = ?").bind(desk.id, formatted).first();
  return r ? rowToRequest(r) : null;
}

export async function updateRequest(
  env: Env,
  desk: Desk,
  id: string,
  patch: { status?: RequestStatus; ownerNote?: string },
): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (patch.status) {
    sets.push("status = ?");
    vals.push(patch.status);
  }
  if (patch.ownerNote !== undefined) {
    sets.push("owner_note = ?");
    vals.push(patch.ownerNote || null);
  }
  if (!sets.length) return;
  sets.push("updated_at = ?");
  vals.push(now());
  await env.DB.prepare(`UPDATE requests SET ${sets.join(", ")} WHERE id = ? AND desk_id = ?`)
    .bind(...vals, id, desk.id)
    .run();
}

export async function recentRequestCount(env: Env, desk: Desk, ipHash: string, seconds: number): Promise<number> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM requests WHERE desk_id = ? AND ip_hash = ? AND created_at > ?")
    .bind(desk.id, ipHash, now() - seconds)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

export async function dailyRequestCount(env: Env, desk: Desk): Promise<number> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM requests WHERE desk_id = ? AND created_at > ?")
    .bind(desk.id, now() - 86400)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

export async function pruneHits(env: Env): Promise<void> {
  await env.DB.prepare("DELETE FROM hits WHERE created_at < ?").bind(now() - 2 * 86400).run();
  // Spam older than 30 days is not worth keeping.
  await env.DB.prepare("DELETE FROM requests WHERE status = 'spam' AND created_at < ?").bind(now() - 30 * 86400).run();
}
