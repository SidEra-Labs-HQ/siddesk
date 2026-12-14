// Glue between the tools and storage: rate limits, sorting, saving and alerting.

import { dailyRequestCount, getRequestByRef, insertRequest, recentRequestCount, type Channel, type Desk } from "./db";
import type { Env } from "./env";
import { triage, type RequestInput } from "./intake";
import { answerQuestion } from "./knowledge";
import { sendAlert } from "./notify";
import { rateLimit } from "./security";
import type { SubmitFail, SubmitOk, ToolBackend } from "./tools";

export const LIMITS = {
  perIpPerHour: 5,
  perDeskPerDay: 200,
  questionsPerIpPerHour: 60,
};

export interface Ctx {
  env: Env;
  origin: string;
  ipHash: string;
  waitUntil: (p: Promise<unknown>) => void;
}

export async function submitRequest(ctx: Ctx, desk: Desk, input: RequestInput, channel: Channel): Promise<SubmitOk | SubmitFail> {
  const { env } = ctx;
  if (desk.status !== "live") return { ok: false, error: "This business isn't taking requests through SidDesk right now." };
  if (input.kind === "booking" && !desk.profile.acceptsBookings) return { ok: false, error: "This business doesn't take booking requests online. Send a message instead." };
  if (input.kind === "quote" && !desk.profile.acceptsQuotes) return { ok: false, error: "This business doesn't take quote requests online. Send a message instead." };
  if ((await recentRequestCount(env, desk, ctx.ipHash, 3600)) >= LIMITS.perIpPerHour) {
    return { ok: false, error: "Too many requests from this connection in the last hour. Please try again later or contact the business directly." };
  }
  if ((await dailyRequestCount(env, desk)) >= LIMITS.perDeskPerDay) {
    return { ok: false, error: "This business has received a lot of requests today. Please contact them directly." };
  }
  const t = triage(input);
  const saved = await insertRequest(env, desk, {
    kind: input.kind,
    channel,
    name: input.name,
    contact: input.contact,
    service: input.service,
    preferredTime: input.preferredTime,
    location: input.location,
    message: input.message,
    priority: t.priority,
    status: t.status,
    triageNote: t.note,
    ipHash: ctx.ipHash,
  });
  ctx.waitUntil(sendAlert(env, desk, saved, `${ctx.origin}/manage/${desk.slug}`));
  return { ok: true, ref: saved.ref, statusUrl: `${ctx.origin}/b/${desk.slug}/r/${saved.ref}` };
}

export function backendFor(ctx: Ctx, desk: Desk, channel: Channel): ToolBackend {
  return {
    submit: (input) => submitRequest(ctx, desk, input, channel),
    status: async (ref) => {
      const r = await getRequestByRef(ctx.env, desk, ref);
      return r ? { ref: r.ref, kind: r.kind, status: r.status, createdAt: r.createdAt } : null;
    },
    answer: async (q) => {
      // Questions can use the AI quota, so they get their own limit.
      if (!(await rateLimit(ctx.env, `ask:${desk.id}:${ctx.ipHash}`, LIMITS.questionsPerIpPerHour, 3600))) {
        return { answer: "Too many questions from this connection in the last hour. Please try again later.", known: false, sources: [] };
      }
      return answerQuestion(ctx.env, desk.profile, q);
    },
  };
}
