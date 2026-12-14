// Remote MCP server per business (Streamable HTTP transport, stateless, JSON responses).
// Add it to Claude, ChatGPT or any MCP client as https://<host>/mcp/<slug>.

import { VERSION } from "../lib/env";
import type { Profile } from "../lib/profile";
import { runTool, toolDefs, type ToolBackend } from "../lib/tools";

export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: any;
}

type RpcResponse = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string; data?: unknown } };

const err = (id: RpcRequest["id"], code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const ok = (id: RpcRequest["id"], result: unknown): RpcResponse => ({ jsonrpc: "2.0", id: id ?? null, result });

export async function handleRpc(slug: string, p: Profile, backend: ToolBackend, msg: RpcRequest): Promise<RpcResponse | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return err(msg?.id ?? null, -32600, "Invalid Request");
  }
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return ok(msg.id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: `siddesk-${slug}`, title: `${p.name} (SidDesk)`, version: VERSION },
        instructions: `Tools for ${p.name}. Read-only tools answer from the business's own approved information. request_booking, request_quote and send_message send a request the business replies to; they are never confirmed bookings or payments. Only send one when the user asked and agreed to share their name and contact details.`,
      });
    }
    case "ping":
      return isNotification ? null : ok(msg.id, {});
    case "tools/list":
      return ok(msg.id, {
        tools: toolDefs(p).map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: false, idempotentHint: t.readOnly, openWorldHint: !t.readOnly },
        })),
      });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {};
      if (!toolDefs(p).some((t) => t.name === name)) return err(msg.id, -32602, `Unknown tool: ${name}`);
      const r = await runTool(p, backend, name, args);
      return ok(msg.id, {
        content: [{ type: "text", text: r.text }],
        ...(r.data !== undefined && !r.isError ? { structuredContent: r.data } : {}),
        isError: Boolean(r.isError),
      });
    }
    case "resources/list":
      return ok(msg.id, { resources: [] });
    case "prompts/list":
      return ok(msg.id, { prompts: [] });
    default:
      if (msg.method.startsWith("notifications/")) return null;
      return isNotification ? null : err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-session-id, authorization",
  "access-control-expose-headers": "mcp-session-id",
};

export async function mcpHttp(req: Request, slug: string, p: Profile, backend: ToolBackend): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method === "GET") {
    // No server-initiated stream: this server is stateless.
    return new Response("This MCP endpoint takes POST requests (Streamable HTTP, JSON responses).", {
      status: 405,
      headers: { ...CORS, allow: "POST, OPTIONS", "content-type": "text/plain" },
    });
  }
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > 64_000) return Response.json(err(null, -32600, "Request too large"), { status: 413, headers: CORS });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(err(null, -32700, "Parse error"), { status: 400, headers: CORS });
  }
  const batch = Array.isArray(body);
  const msgs = (batch ? body : [body]) as RpcRequest[];
  if (msgs.length === 0 || msgs.length > 20) return Response.json(err(null, -32600, "Invalid Request"), { status: 400, headers: CORS });
  const out: RpcResponse[] = [];
  for (const m of msgs) {
    const r = await handleRpc(slug, p, backend, m);
    if (r) out.push(r);
  }
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return Response.json(batch ? out : out[0], { headers: { ...CORS, "cache-control": "no-store" } });
}
