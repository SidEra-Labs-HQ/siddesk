// The actions a business offers to AI agents. One definition feeds the WebMCP script, the MCP
// endpoint and the JSON API, so all three always agree.

import type { Answer } from "./knowledge";
import type { RequestInput } from "./intake";
import { validateRequest } from "./intake";
import { addressLine, formatHours, openNow, type Profile } from "./profile";

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
}

export interface ToolResult {
  text: string;
  data?: unknown;
  isError?: boolean;
}

export interface SubmitOk {
  ok: true;
  ref: string;
  statusUrl: string;
}
export interface SubmitFail {
  ok: false;
  error: string;
}

export interface ToolBackend {
  submit(input: RequestInput): Promise<SubmitOk | SubmitFail>;
  status(ref: string): Promise<{ ref: string; kind: string; status: string; createdAt: number } | null>;
  answer(question: string): Promise<Answer>;
}

const contactProps = {
  name: { type: "string", description: "Full name of the person the business should reply to." },
  contact: { type: "string", description: "Email address or phone number for the reply." },
};

export function toolDefs(p: Profile): ToolDef[] {
  const n = p.name || "this business";
  const serviceNames = [...new Set(p.services.filter((s) => s.bookable).map((s) => s.name))];
  const defs: ToolDef[] = [
    {
      name: "get_business_info",
      title: "Business details",
      description: `Get ${n}'s description, contact details, address, area served, languages and policies.`,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      readOnly: true,
    },
    {
      name: "list_services",
      title: "List services",
      description: `List the services ${n} offers, with prices and durations where known.`,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      readOnly: true,
    },
    {
      name: "get_opening_hours",
      title: "Opening hours",
      description: `Get ${n}'s opening hours and whether it is open right now.`,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      readOnly: true,
    },
    {
      name: "ask_question",
      title: "Ask a question",
      description: `Ask a question about ${n}. Answers come only from the business's own approved information; if it isn't covered, use send_message.`,
      inputSchema: {
        type: "object",
        properties: { question: { type: "string", description: "The question, in plain words." } },
        required: ["question"],
        additionalProperties: false,
      },
      readOnly: true,
    },
  ];
  if (p.acceptsBookings) {
    defs.push({
      name: "request_booking",
      title: "Request a booking",
      description: `Send ${n} a booking request on the user's behalf. This is a request, not a confirmed booking: the business replies to the contact given to confirm a time. Only call this when the user has asked to book and agreed to share their name and contact details.`,
      inputSchema: {
        type: "object",
        properties: {
          ...contactProps,
          service: serviceNames.length
            ? { type: "string", description: "The service wanted.", enum: serviceNames }
            : { type: "string", description: "The service wanted." },
          preferred_time: { type: "string", description: "Days and times that suit, e.g. 'Tuesday or Thursday after 3pm'." },
          notes: { type: "string", description: "Anything else the business should know." },
        },
        required: ["name", "contact", "preferred_time"],
        additionalProperties: false,
      },
      readOnly: false,
    });
  }
  if (p.acceptsQuotes) {
    defs.push({
      name: "request_quote",
      title: "Request a quote",
      description: `Ask ${n} for a price quote on the user's behalf. The business replies to the contact given. Only call this when the user has asked for a quote and agreed to share their contact details.`,
      inputSchema: {
        type: "object",
        properties: {
          ...contactProps,
          details: { type: "string", description: "Describe the job: what, where, how big, any deadline." },
          service: { type: "string", description: "The service it relates to, if known." },
          location: { type: "string", description: "Where the work is, if it matters (town or postcode)." },
        },
        required: ["name", "contact", "details"],
        additionalProperties: false,
      },
      readOnly: false,
    });
  }
  defs.push(
    {
      name: "send_message",
      title: "Send a message",
      description: `Send ${n} a message on the user's behalf (a question the profile doesn't answer, or anything else). The business replies to the contact given.`,
      inputSchema: {
        type: "object",
        properties: { ...contactProps, message: { type: "string", description: "The message." } },
        required: ["name", "contact", "message"],
        additionalProperties: false,
      },
      readOnly: false,
    },
    {
      name: "check_request_status",
      title: "Check a request",
      description: "Check the status of a request sent earlier, using the reference it returned (like K7Q-M2XP).",
      inputSchema: {
        type: "object",
        properties: { reference: { type: "string", description: "The reference from an earlier request." } },
        required: ["reference"],
        additionalProperties: false,
      },
      readOnly: true,
    },
  );
  return defs;
}

function businessInfo(p: Profile): ToolResult {
  const lines = [
    `${p.name}${p.tagline ? ` — ${p.tagline}` : ""}`,
    p.description,
    p.phone && `Phone: ${p.phone}`,
    p.email && `Email: ${p.email}`,
    p.website && `Website: ${p.website}`,
    addressLine(p.address) && `Address: ${addressLine(p.address)}`,
    p.areaServed.length ? `Areas served: ${p.areaServed.join(", ")}` : "",
    p.languages.length ? `Languages: ${p.languages.join(", ")}` : "",
    p.responseTime && `Response time: ${p.responseTime}`,
    ...p.policies.map((x) => `${x.title}: ${x.text}`),
  ].filter(Boolean);
  return {
    text: lines.join("\n"),
    data: {
      name: p.name,
      tagline: p.tagline,
      description: p.description,
      category: p.category,
      phone: p.phone,
      email: p.email,
      website: p.website,
      address: p.address,
      areaServed: p.areaServed,
      languages: p.languages,
      policies: p.policies,
      acceptsBookings: p.acceptsBookings,
      acceptsQuotes: p.acceptsQuotes,
      responseTime: p.responseTime,
    },
  };
}

function services(p: Profile): ToolResult {
  if (!p.services.length) return { text: `${p.name} hasn't listed its services. Use ask_question or send_message.`, data: { services: [] } };
  return {
    text: p.services
      .map((s) => `- ${s.name}${s.price ? ` (${s.price})` : ""}${s.duration ? `, ${s.duration}` : ""}${s.description ? `: ${s.description}` : ""}${s.bookable ? "" : " [not bookable online]"}`)
      .join("\n"),
    data: { services: p.services },
  };
}

function hours(p: Profile): ToolResult {
  const o = openNow(p);
  if (!o) return { text: `${p.name} hasn't published opening hours.${p.hoursNote ? " " + p.hoursNote : ""}`, data: { hours: [], openNow: null } };
  return {
    text: [
      `${p.name} is ${o.open ? "OPEN" : "CLOSED"} now (${o.day} ${o.localTime}, ${p.timezone}).`,
      ...p.hours.map((h) => `${h.day}: ${formatHours(h)}`),
      p.hoursNote,
    ]
      .filter(Boolean)
      .join("\n"),
    data: { timezone: p.timezone, openNow: o.open, localTime: o.localTime, hours: p.hours, note: p.hoursNote },
  };
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export async function runTool(p: Profile, backend: ToolBackend, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const def = toolDefs(p).find((d) => d.name === name);
  if (!def) return { text: `Unknown tool "${name}". Available: ${toolDefs(p).map((d) => d.name).join(", ")}.`, isError: true };
  switch (name) {
    case "get_business_info":
      return businessInfo(p);
    case "list_services":
      return services(p);
    case "get_opening_hours":
      return hours(p);
    case "ask_question": {
      const q = str(args.question).trim();
      if (!q) return { text: "question is required.", isError: true };
      const a = await backend.answer(q);
      return { text: a.answer, data: { known: a.known } };
    }
    case "check_request_status": {
      const ref = str(args.reference).trim();
      if (!ref) return { text: "reference is required.", isError: true };
      const s = await backend.status(ref);
      if (!s) return { text: `No request found with reference ${ref}.`, isError: true };
      const words: Record<string, string> = {
        new: "received, waiting for the business to reply",
        replied: "the business has replied to the contact given",
        closed: "closed",
        spam: "closed",
      };
      return { text: `Request ${s.ref} (${s.kind}): ${words[s.status] ?? s.status}.`, data: { reference: s.ref, kind: s.kind, status: s.status === "spam" ? "closed" : s.status } };
    }
    case "request_booking":
    case "request_quote":
    case "send_message": {
      const kind = name === "request_booking" ? "booking" : name === "request_quote" ? "quote" : "message";
      const v = validateRequest({ ...args, kind }, kind);
      if (!v.ok) return { text: `Not sent. ${v.errors.join(" ")}`, isError: true };
      if (kind === "booking" && v.value.service && p.services.length) {
        const match = p.services.find((s) => s.name.toLowerCase() === v.value.service.toLowerCase());
        if (match && !match.bookable) return { text: `"${match.name}" can't be booked online. Use send_message instead.`, isError: true };
      }
      const r = await backend.submit(v.value);
      if (!r.ok) return { text: `Not sent. ${r.error}`, isError: true };
      const what = kind === "booking" ? "Booking request" : kind === "quote" ? "Quote request" : "Message";
      return {
        text: `${what} sent to ${p.name}. Reference: ${r.ref}. ${kind === "booking" ? "This is not a confirmed booking yet: " : ""}${p.name} will reply to ${v.value.contact}${p.responseTime ? ` (${p.responseTime})` : ""}. Check progress with check_request_status.`,
        data: { reference: r.ref, statusUrl: r.statusUrl, confirmed: false },
      };
    }
  }
  return { text: "Unsupported tool.", isError: true };
}
