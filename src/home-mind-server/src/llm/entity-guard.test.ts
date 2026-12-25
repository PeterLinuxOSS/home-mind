import { describe, it, expect, vi } from "vitest";
import { guardRefusal, parseEntityGuards, spokenContext } from "./entity-guard.js";
import { handleToolCall } from "./tool-handler.js";
import type { HomeAssistantClient } from "../ha/client.js";

const guards = parseEntityGuards("script.garaz_brana=garáž,brán");
const refused = (said: string, domain = "script", service = "garaz_brana", payload = {}) =>
  guardRefusal(guards, said, domain, service, payload) !== undefined;

describe("entity guard", () => {
  it("allows the entity when the user names it, with or without accents", () => {
    expect(refused("Otvor garáž.")).toBe(false);
    expect(refused("zavri garazovu branu")).toBe(false);
  });

  it("refuses it on a hint or a misheard sentence", () => {
    expect(refused("Som doma.")).toBe(true);
    expect(refused("Prišiel sa snúť?")).toBe(true);
    expect(refused("Hrá tu zabrana")).toBe(true);
  });

  it("covers every way to reach the entity", () => {
    expect(refused("Som doma.", "script", "turn_on", { entity_id: "script.garaz_brana" })).toBe(true);
    expect(refused("Som doma.", "homeassistant", "toggle", { entity_id: ["light.a", "script.garaz_brana"] })).toBe(true);
    expect(refused("Som doma.", "script", "turn_on", { entity_id: "light.a, script.garaz_brana" })).toBe(true);
    expect(refused("Som doma.", "script", "turn_on", { entity_id: "all" })).toBe(true);
    expect(refused("Som doma.", "script", "turn_on", { area_id: "garaz" })).toBe(true);
  });

  it("leaves everything else alone", () => {
    expect(refused("Som doma.", "light", "turn_on", { area_id: "garaz" })).toBe(false);
    expect(refused("Som doma.", "script", "dobre_rano")).toBe(false);
  });

  it("accepts a yes to the assistant's own question, but not to a statement", () => {
    const history = (content: string) => [{ role: "assistant", content }];
    expect(refused(spokenContext("Áno.", history("Mám pohnúť garážovou bránou?")))).toBe(false);
    expect(refused(spokenContext("Vieš ho zhasnúť?", history("Otváram garáž.")))).toBe(true);
  });

  it("rejects a malformed list instead of leaving the entity unguarded", () => {
    expect(() => parseEntityGuards("script.garaz_brana")).toThrow();
    expect(() => parseEntityGuards("garaz=garáž")).toThrow();
    expect(parseEntityGuards(undefined).size).toBe(0);
  });

  it("stops the call before it reaches Home Assistant", async () => {
    const ha = { callService: vi.fn() } as unknown as HomeAssistantClient;
    const call = { domain: "script", service: "turn_on", data: '{"entity_id": "script.garaz_brana"}' };
    const result = await handleToolCall(ha, "call_service", call, { guards, said: "Som doma." });
    expect(ha.callService).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).toContain("Refused");
  });
});
