// Shared fixtures for the unit tests. Plain data plus a recording fake of the tool backend.

import { vi } from "vitest";
import type { Desk, DeskRequest } from "../src/lib/db";
import type { PageData } from "../src/lib/extract-core";
import type { RequestInput } from "../src/lib/intake";
import type { Answer } from "../src/lib/knowledge";
import { normaliseProfile, type Profile } from "../src/lib/profile";
import type { SubmitFail, SubmitOk, ToolBackend } from "../src/lib/tools";

export const ORIGIN = "https://siddesk.test";
export const SLUG = "bright-smile";

/** A complete, normalised profile: a dental practice in Leeds (Europe/London). */
export function sampleProfile(overrides: Record<string, unknown> = {}): Profile {
  return normaliseProfile({
    name: "Bright Smile Dental",
    tagline: "Family dentist in central Leeds",
    description: "Check-ups, hygiene and whitening for the whole family.",
    category: "Dentist",
    phone: "0113 496 0000",
    email: "hello@brightsmile.test",
    website: "https://brightsmile.test/",
    address: { street: "12 Briggate", city: "Leeds", region: "West Yorkshire", postalCode: "LS1 6HD", country: "United Kingdom" },
    areaServed: ["Leeds", "Bradford"],
    timezone: "Europe/London",
    hours: [
      { day: "Monday", opens: "09:00", closes: "17:30" },
      { day: "Tuesday", opens: "09:00", closes: "17:30" },
      { day: "Wednesday", opens: "09:00", closes: "17:30" },
      { day: "Thursday", opens: "09:00", closes: "17:30" },
      { day: "Friday", opens: "09:00", closes: "17:30" },
      { day: "Saturday", opens: "10:00", closes: "14:00" },
      { day: "Sunday", closed: true },
    ],
    hoursNote: "Closed on bank holidays.",
    services: [
      { name: "Check-up", price: "£45", duration: "30 min", description: "Full examination and advice.", bookable: true },
      { name: "Teeth whitening", price: "from £250", duration: "60 min", description: "", bookable: true },
      { name: "Emergency appointment", price: "£80", duration: "", description: "Same-day pain relief.", bookable: false },
    ],
    faqs: [{ q: "Do you take new patients?", a: "Yes, NHS and private patients are welcome." }],
    policies: [{ title: "Cancellations", text: "Please give 24 hours' notice." }],
    languages: ["English", "Polish"],
    acceptsBookings: true,
    acceptsQuotes: true,
    responseTime: "We reply within one working day",
    ...overrides,
  });
}

export function sampleDesk(profile: Profile = sampleProfile(), slug = SLUG): Desk {
  return {
    id: "desk-1",
    slug,
    status: "live",
    profile,
    adminTokenHash: "0".repeat(64),
    ownerEmail: "owner@brightsmile.test",
    sourceUrl: null,
    createdAt: 1_765_000_000,
    updatedAt: 1_765_000_000,
    publishedAt: 1_765_000_000,
  };
}

export function sampleRequest(overrides: Partial<DeskRequest> = {}): DeskRequest {
  return {
    id: "req-1",
    deskId: "desk-1",
    ref: "K7Q-M2XP",
    kind: "booking",
    channel: "page",
    name: "Jane Doe",
    contact: "jane@example.com",
    service: "Check-up",
    preferredTime: "Tuesday after 3pm",
    location: null,
    message: null,
    status: "new",
    priority: "normal",
    triageNote: null,
    ownerNote: null,
    createdAt: 1_765_000_000,
    updatedAt: 1_765_000_000,
    ...overrides,
  };
}

export function pageData(overrides: Partial<PageData> = {}): PageData {
  return { url: "https://example.test/", title: "", metaDescription: "", siteName: "", jsonLd: [], tel: [], mailto: [], headings: [], links: [], text: "", ...overrides };
}

/** A ToolBackend that records every call. */
export interface RecordingBackend extends ToolBackend {
  submitted: RequestInput[];
  statusLookups: string[];
  questions: string[];
}

export function fakeBackend(
  opts: { submit?: SubmitOk | SubmitFail; statuses?: Record<string, { kind: string; status: string }>; answer?: Answer } = {},
): RecordingBackend {
  const backend: RecordingBackend = {
    submitted: [],
    statusLookups: [],
    questions: [],
    async submit(input) {
      backend.submitted.push(input);
      return opts.submit ?? { ok: true, ref: "K7Q-M2XP", statusUrl: `${ORIGIN}/b/${SLUG}/r/K7Q-M2XP` };
    },
    async status(ref) {
      backend.statusLookups.push(ref);
      const s = opts.statuses?.[ref];
      return s ? { ref, kind: s.kind, status: s.status, createdAt: 1_765_000_000 } : null;
    },
    async answer(question) {
      backend.questions.push(question);
      return opts.answer ?? { answer: `Answer to: ${question}`, known: true, sources: [] };
    },
  };
  return backend;
}

/** Freeze `new Date()` at an instant. Only Date is faked, so promises behave normally. Undo with vi.useRealTimers(). */
export function freezeTime(iso: string): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
}
