// Free-tier AI: Workers AI (binding) or Google Gemini (owner-supplied key). Every caller must
// cope with `null` (no provider, quota used up, bad output) and fall back to rules.

import type { Env } from "./env";

export type Provider = "workers-ai" | "gemini";

export function providers(env: Env): Provider[] {
  const mode = (env.AI_PROVIDER ?? "auto").toLowerCase();
  if (mode === "none") return [];
  if (mode === "workers-ai") return env.AI ? ["workers-ai"] : [];
  if (mode === "gemini") return env.GEMINI_API_KEY ? ["gemini"] : [];
  const out: Provider[] = [];
  if (env.AI) out.push("workers-ai");
  if (env.GEMINI_API_KEY) out.push("gemini");
  return out;
}

export function aiAvailable(env: Env): boolean {
  return providers(env).length > 0;
}

interface Ask {
  system: string;
  user: string;
  json: boolean;
  maxTokens: number;
}

async function viaWorkersAi(env: Env, a: Ask): Promise<string | null> {
  if (!env.AI) return null;
  const model = env.WORKERS_AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast";
  const out = (await env.AI.run(model as any, {
    messages: [
      { role: "system", content: a.system },
      { role: "user", content: a.user },
    ],
    max_tokens: a.maxTokens,
    temperature: 0.1,
  } as any)) as any;
  const r = out?.response;
  if (typeof r === "string") return r;
  if (r && typeof r === "object") return JSON.stringify(r);
  return null;
}

async function viaGemini(env: Env, a: Ask): Promise<string | null> {
  if (!env.GEMINI_API_KEY) return null;
  const model = env.GEMINI_MODEL || "gemini-2.5-flash";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: a.system }] },
      contents: [{ role: "user", parts: [{ text: a.user }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: a.maxTokens,
        ...(a.json ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as any;
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  return parts.map((p: any) => (typeof p?.text === "string" ? p.text : "")).join("") || null;
}

export async function complete(env: Env, a: Ask): Promise<string | null> {
  for (const p of providers(env)) {
    try {
      const out = p === "workers-ai" ? await viaWorkersAi(env, a) : await viaGemini(env, a);
      if (out && out.trim()) return out.trim();
    } catch (e) {
      console.warn(`AI provider ${p} failed: ${String(e).slice(0, 200)}`);
    }
  }
  return null;
}

/** Pull the first JSON object out of a model reply (models like to wrap it in prose or fences). */
export function parseJsonObject(text: string | null): Record<string, unknown> | null {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1]! : text;
  const start = body.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        try {
          const v = JSON.parse(body.slice(start, i + 1));
          return v && typeof v === "object" && !Array.isArray(v) ? v : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export async function completeJson(env: Env, a: Omit<Ask, "json">): Promise<Record<string, unknown> | null> {
  return parseJsonObject(await complete(env, { ...a, json: true }));
}
