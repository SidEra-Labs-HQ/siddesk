// Optional email alerts to the owner (Resend free tier). Never blocks a request from being saved.

import type { DeskRequest, Desk } from "./db";
import type { Env } from "./env";
import { kindLabel } from "./intake";

export function alertsConfigured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY && env.MAIL_FROM);
}

export function alertText(desk: Desk, r: DeskRequest, manageUrl: string): { subject: string; text: string } {
  const label = kindLabel(r.kind);
  const subject = `${r.priority === "urgent" ? "[Urgent] " : ""}${label} for ${desk.profile.name} from ${r.name} (${r.ref})`;
  const lines = [
    `${label} via ${r.channel === "page" ? "your SidDesk page" : r.channel === "webmcp" ? "an AI assistant on your website" : r.channel === "mcp" ? "an AI assistant (MCP)" : "the SidDesk API"}.`,
    "",
    `Reference: ${r.ref}`,
    `Name: ${r.name}`,
    `Contact: ${r.contact}`,
    r.service ? `Service: ${r.service}` : "",
    r.preferredTime ? `Preferred time: ${r.preferredTime}` : "",
    r.location ? `Location: ${r.location}` : "",
    r.message ? `\n${r.message}\n` : "",
    r.triageNote ? `Note: ${r.triageNote}` : "",
    "",
    r.kind === "booking" ? "Nothing is booked yet. Reply to the customer to confirm a time." : "Reply to the customer directly.",
    `Open your inbox: ${manageUrl}`,
  ];
  return { subject, text: lines.filter((l) => l !== "").join("\n") };
}

export async function sendAlert(env: Env, desk: Desk, r: DeskRequest, manageUrl: string): Promise<void> {
  if (!alertsConfigured(env) || !desk.ownerEmail || r.status === "spam") return;
  const { subject, text } = alertText(desk, r, manageUrl);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [desk.ownerEmail], subject, text }),
    });
    if (!res.ok) console.warn(`alert email failed: HTTP ${res.status}`);
  } catch (e) {
    console.warn(`alert email failed: ${String(e).slice(0, 200)}`);
  }
}
