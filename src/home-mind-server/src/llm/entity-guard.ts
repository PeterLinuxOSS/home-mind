import { foldAccents } from "../ha/client.js";

/**
 * Entities the model may only act on when the user named them.
 *
 * A prompt rule does not hold here: told never to open the garage on "I'm home",
 * Gemini Flash-Lite still did so 10 times out of 10.
 */
export type EntityGuards = Map<string, string[]>;

/** Parses "script.gate=gate,garage; lock.door=door". Words match the start of a word, without accents. */
export function parseEntityGuards(spec: string | undefined): EntityGuards {
  const guards: EntityGuards = new Map();
  for (const part of (spec ?? "").split(";")) {
    if (!part.trim()) continue;
    const [entity, list] = part.split("=");
    const words = (list ?? "").split(",").map((w) => foldAccents(w.trim())).filter(Boolean);
    // Failing loudly: a typo here would otherwise leave the entity unguarded.
    if (!entity.includes(".") || words.length === 0) {
      throw new Error(`GUARDED_ENTITIES: expected "domain.entity=word,word", got "${part.trim()}"`);
    }
    guards.set(entity.trim().toLowerCase(), words);
  }
  return guards;
}

const WIDE_TARGETS = ["area_id", "floor_id", "label_id", "device_id"];

/** Does this call reach the entity, by name, as a script's own service, or through an area? */
function reaches(
  entity: string,
  domain: string,
  service: string,
  payload: Record<string, unknown>
): boolean {
  const [entityDomain] = entity.split(".");
  if (`${domain}.${service}`.toLowerCase() === entity) return true;
  const ids = [payload.entity_id].flat().flatMap((id) => String(id ?? "").toLowerCase().split(","));
  if (ids.some((id) => id.trim() === entity)) return true;
  const sameDomain = domain === entityDomain || domain === "homeassistant";
  return sameDomain && (ids.includes("all") || WIDE_TARGETS.some((key) => payload[key] !== undefined));
}

/** What to tell the model when it may not make this call, or undefined when it may. */
export function guardRefusal(
  guards: EntityGuards,
  said: string,
  domain: string,
  service: string,
  payload: Record<string, unknown>
): string | undefined {
  const words = foldAccents(said).split(/[^\p{L}\p{N}]+/u);
  for (const [entity, required] of guards) {
    if (!reaches(entity, domain, service, payload)) continue;
    if (required.some((r) => words.some((w) => w.startsWith(r)))) continue;
    return (
      `Refused: ${entity} may only be used when the user names it, and they did not. ` +
      `Nothing was called. Do not retry. Unless they asked for something else, ask whether they meant it.`
    );
  }
  return undefined;
}

/** The user's words, plus the assistant's own question when they are answering one ("Yes."). */
export function spokenContext(
  message: string,
  history: { role: string; content: string }[]
): string {
  const last = history.at(-1);
  const asked = last?.role === "assistant" && last.content.trim().endsWith("?") ? last.content : "";
  return `${asked} ${message}`;
}
