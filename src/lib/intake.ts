// Validation and sorting for incoming requests. Pure functions: no I/O, easy to test.

import type { Priority, RequestKind, RequestStatus } from "./db";
import { clean } from "./profile";

export interface RequestInput {
  kind: RequestKind;
  name: string;
  contact: string;
  service: string;
  preferredTime: string;
  location: string;
  message: string;
}

export type Validation = { ok: true; value: RequestInput } | { ok: false; errors: string[] };

const KINDS: RequestKind[] = ["booking", "quote", "message"];

function multiline(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const s = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return s.length > max ? s.slice(0, max) : s;
}

export function looksLikeContact(s: string): boolean {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) return true;
  const digits = s.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 && /^[+\d\s().-]+$/.test(s);
}

/**
 * Accepts loosely-shaped input from forms, WebMCP and MCP. Field aliases are allowed because
 * agents don't always use the exact names.
 */
export function validateRequest(raw: Record<string, unknown>, kindHint?: RequestKind): Validation {
  const kindRaw = String(raw.kind ?? kindHint ?? "").toLowerCase();
  const kind = (KINDS as string[]).includes(kindRaw) ? (kindRaw as RequestKind) : kindHint;
  const value: RequestInput = {
    kind: kind ?? "message",
    name: clean(raw.name ?? raw.customer_name ?? raw.full_name, 100),
    contact: clean(raw.contact ?? raw.email ?? raw.phone ?? raw.contact_details, 120),
    service: clean(raw.service ?? raw.service_name, 200),
    preferredTime: clean(raw.preferred_time ?? raw.preferredTime ?? raw.preferred_times ?? raw.when, 300),
    location: clean(raw.location ?? raw.address ?? raw.postcode, 200),
    message: multiline(raw.message ?? raw.details ?? raw.notes ?? raw.question, 3000),
  };
  const errors: string[] = [];
  if (!kind) errors.push("kind must be booking, quote or message.");
  if (!value.name) errors.push("name is required: the name of the person the business should reply to.");
  if (!value.contact) errors.push("contact is required: an email address or phone number for the reply.");
  else if (!looksLikeContact(value.contact)) errors.push("contact must be an email address or a phone number.");
  if (value.kind === "booking" && !value.preferredTime) errors.push("preferred_time is required for a booking: say which days or times suit.");
  if (value.kind === "quote" && !value.message) errors.push("details are required for a quote: describe the job.");
  if (value.kind === "message" && !value.message) errors.push("message is required.");
  return errors.length ? { ok: false, errors } : { ok: true, value };
}

const URGENT = /\b(urgent|emergency|asap|as soon as possible|today|tonight|right now|immediately|leak(?:ing)?|flood(?:ing)?|burst|no heat(?:ing)?|no hot water|severe pain|bleeding|swollen|broken|locked out|gas smell|smell(?:s)? gas|sparking)\b/i;
const SPAMMY = /\b(seo|backlinks?|crypto|bitcoin|forex|casino|viagra|loan offer|guest post|rank (?:your|on) google|web ?design services|increase (?:your )?traffic|whatsapp me)\b/i;

export interface Triage {
  priority: Priority;
  status: RequestStatus;
  note: string;
}

/** Rule-based sorting. Cheap and predictable; AI can add a summary on top but never decides spam alone. */
export function triage(r: RequestInput): Triage {
  const text = `${r.service} ${r.preferredTime} ${r.message}`;
  const links = (r.message.match(/https?:\/\/|www\./gi) ?? []).length;
  const spamHits = (text.match(new RegExp(SPAMMY.source, "gi")) ?? []).length;
  if (links >= 3 || spamHits >= 2 || (spamHits >= 1 && links >= 1)) {
    return { priority: "low", status: "spam", note: "Looks like marketing spam (links or sales phrases)." };
  }
  if (URGENT.test(text)) {
    const word = text.match(URGENT)?.[0] ?? "urgent";
    return { priority: "urgent", status: "new", note: `Marked urgent: mentions "${word.toLowerCase()}".` };
  }
  return { priority: "normal", status: "new", note: "" };
}

export function kindLabel(kind: RequestKind): string {
  return kind === "booking" ? "Booking request" : kind === "quote" ? "Quote request" : "Message";
}
