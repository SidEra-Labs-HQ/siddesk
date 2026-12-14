// Tools, MCP, intake, knowledge and the generated agent surfaces.
import { describe, expect, it } from "vitest";
import { triage, validateRequest } from "../src/lib/intake";
import { answerQuestion, retrieve } from "../src/lib/knowledge";
import { alertText } from "../src/lib/notify";
import { runTool, toolDefs } from "../src/lib/tools";
import { handleRpc, SUPPORTED_VERSIONS } from "../src/surfaces/mcp";
import { llmsTxt, schemaOrg, webmcpScript } from "../src/surfaces/agent";
import { fakeBackend, ORIGIN, sampleDesk, sampleProfile, sampleRequest, SLUG } from "./helpers";

describe("validateRequest", () => {
  it("requires fields per kind", () => {
    expect(validateRequest({ kind: "booking", name: "A", contact: "a@b.co" })).toMatchObject({ ok: false });
    expect(validateRequest({ kind: "quote", name: "A", contact: "a@b.co" })).toMatchObject({ ok: false });
    expect(validateRequest({ kind: "message", name: "A", contact: "a@b.co", message: "hi" })).toMatchObject({ ok: true });
    expect(validateRequest({ kind: "nope", name: "A", contact: "a@b.co", message: "x" })).toMatchObject({ ok: false });
  });
  it("accepts aliases and checks the contact", () => {
    const v = validateRequest({ customer_name: "A", phone: "+44 113 496 0000", when: "Tue", notes: "n" }, "booking");
    expect(v).toMatchObject({ ok: true, value: { name: "A", preferredTime: "Tue", message: "n" } });
    expect(validateRequest({ name: "A", contact: "call me maybe", message: "x" }, "message").ok).toBe(false);
  });
});

describe("triage", () => {
  const base = { kind: "message" as const, name: "A", contact: "a@b.co", service: "", preferredTime: "", location: "" };
  it("flags urgent words", () => expect(triage({ ...base, message: "Burst pipe, flooding!" }).priority).toBe("urgent"));
  it("flags spam", () => expect(triage({ ...base, message: "Boost your SEO with backlinks https://x.test" }).status).toBe("spam"));
  it("leaves ordinary messages alone", () => expect(triage({ ...base, message: "Do you do Saturdays?" })).toMatchObject({ priority: "normal", status: "new" }));
});

describe("knowledge", () => {
  const p = sampleProfile();
  it("retrieves relevant facts", () => {
    expect(retrieve(p, "How much is teeth whitening?")[0]?.text).toContain("Teeth whitening");
  });
  it("says when the profile doesn't cover it", async () => {
    const a = await answerQuestion(null, p, "Do you sell bicycles?");
    expect(a.known).toBe(false);
  });
  it("answers from facts without AI", async () => {
    const a = await answerQuestion(null, p, "Do you take new patients?");
    expect(a).toMatchObject({ known: true });
    expect(a.answer).toContain("NHS");
  });
});

describe("tools", () => {
  it("offers request tools only when accepted, with a bookable-service enum", () => {
    const names = toolDefs(sampleProfile()).map((t) => t.name);
    expect(names).toEqual(["get_business_info", "list_services", "get_opening_hours", "ask_question", "request_booking", "request_quote", "send_message", "check_request_status"]);
    const booking = toolDefs(sampleProfile()).find((t) => t.name === "request_booking")!;
    expect((booking.inputSchema as any).properties.service.enum).toEqual(["Check-up", "Teeth whitening"]);
    const none = toolDefs(sampleProfile({ acceptsBookings: false, acceptsQuotes: false })).map((t) => t.name);
    expect(none).not.toContain("request_booking");
    expect(none).not.toContain("request_quote");
  });

  it("runs read-only tools", async () => {
    const b = fakeBackend();
    const p = sampleProfile();
    expect((await runTool(p, b, "get_business_info", {})).text).toContain("Bright Smile Dental");
    expect((await runTool(p, b, "list_services", {})).text).toContain("[not bookable online]");
    expect((await runTool(p, b, "get_opening_hours", {})).text).toMatch(/Monday: 09:00–17:30/);
    expect((await runTool(p, b, "ask_question", { question: "parking?" })).text).toBe("Answer to: parking?");
  });

  it("submits valid requests and rejects bad ones", async () => {
    const b = fakeBackend();
    const p = sampleProfile();
    const ok = await runTool(p, b, "request_booking", { name: "Jane", contact: "jane@example.com", preferred_time: "Tue", service: "Check-up" });
    expect(ok.isError).toBeFalsy();
    expect(ok.text).toContain("K7Q-M2XP");
    expect(b.submitted[0]).toMatchObject({ kind: "booking", name: "Jane" });
    expect((await runTool(p, b, "request_booking", { name: "Jane" })).isError).toBe(true);
    expect((await runTool(p, b, "request_booking", { name: "J", contact: "j@x.co", preferred_time: "Tue", service: "Emergency appointment" })).isError).toBe(true);
    expect((await runTool(p, b, "nope", {})).isError).toBe(true);
    const failing = fakeBackend({ submit: { ok: false, error: "Too many" } });
    expect((await runTool(p, failing, "send_message", { name: "J", contact: "j@x.co", message: "hi" })).text).toContain("Too many");
  });

  it("reports status, hiding spam", async () => {
    const b = fakeBackend({ statuses: { "AAA-BBBB": { kind: "message", status: "spam" } } });
    const r = await runTool(sampleProfile(), b, "check_request_status", { reference: "AAA-BBBB" });
    expect(r.data).toMatchObject({ status: "closed" });
    expect((await runTool(sampleProfile(), b, "check_request_status", { reference: "ZZZ-ZZZZ" })).isError).toBe(true);
  });
});

describe("MCP", () => {
  const p = sampleProfile();
  const rpc = (msg: any) => handleRpc(SLUG, p, fakeBackend(), msg);
  it("negotiates the protocol version", async () => {
    expect(((await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })) as any).result.protocolVersion).toBe("2025-06-18");
    expect(((await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "1999-01-01" } })) as any).result.protocolVersion).toBe(SUPPORTED_VERSIONS[0]);
  });
  it("lists and calls tools", async () => {
    const list = (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })) as any;
    expect(list.result.tools).toHaveLength(8);
    expect(list.result.tools[0].annotations.readOnlyHint).toBe(true);
    const call = (await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_services", arguments: {} } })) as any;
    expect(call.result.isError).toBe(false);
    expect(call.result.content[0].text).toContain("Check-up");
    const bad = (await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "send_message", arguments: {} } })) as any;
    expect(bad.result.isError).toBe(true);
  });
  it("returns JSON-RPC errors", async () => {
    expect(((await rpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "nope" } })) as any).error.code).toBe(-32602);
    expect(((await rpc({ jsonrpc: "2.0", id: 6, method: "nope" })) as any).error.code).toBe(-32601);
    expect(((await rpc({ id: 7, method: "ping" })) as any).error.code).toBe(-32600);
    expect(await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
  });
});

describe("agent surfaces", () => {
  const desk = sampleDesk();
  it("builds JSON-LD without undefined keys", () => {
    const ld = schemaOrg(desk.profile, `${ORIGIN}/b/${SLUG}`) as any;
    expect(ld["@type"]).toBe("Dentist");
    expect(ld.openingHoursSpecification).toHaveLength(6);
    expect(JSON.stringify(ld)).not.toContain("undefined");
    expect(ld.subjectOf["@type"]).toBe("FAQPage");
  });
  it("writes llms.txt", () => {
    const t = llmsTxt(desk, ORIGIN);
    expect(t.startsWith("# Bright Smile Dental")).toBe(true);
    expect(t).toContain(`${ORIGIN}/mcp/${SLUG}`);
  });
  it("writes a safe WebMCP script", () => {
    const evil = sampleDesk(sampleProfile({ name: "Evil */ </script><script>alert(1)" }));
    const js = webmcpScript(evil, ORIGIN, false);
    expect(js).not.toContain("</script>");
    expect(js).toContain(`${ORIGIN}/api/b/${SLUG}/tools/`);
    expect(js).toContain('"request_booking"');
    expect(webmcpScript(desk, ORIGIN, true)).not.toContain('"request_booking"');
  });
  it("writes owner alert emails", () => {
    const a = alertText(desk, sampleRequest({ priority: "urgent" }), `${ORIGIN}/manage/${SLUG}`);
    expect(a.subject).toMatch(/^\[Urgent\] Booking request/);
    expect(a.text).toContain("Nothing is booked yet");
  });
});
