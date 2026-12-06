import "server-only";
/**
 * Calls the vision model for ADR-0009 (photo → homework proposals). Sends only the photo and today's date.
 * Never logs the image, the model text or any token; only status codes.
 */
import { prompt, TOOL } from "@familyos/ai/homework";
import type { AnthropicEnv } from "./env.ts";

/** status: the model API's HTTP status (0 = no answer), so a setup problem (key, model, credit) can be told apart. */
export class ModelError extends Error { constructor(public readonly code: "timeout" | "upstream" | "no_tool", public readonly status = 0, public readonly detail = "") { super(code); } }

export async function readHomework(env: AnthropicEnv, dataUrl: string, today: string, weekday: string): Promise<unknown> {
  const [, mediaType, data] = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl)!;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25_000);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: ctrl.signal,
      headers: { "content-type": "application/json", "x-api-key": env.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: env.model, max_tokens: 1500,
        // Newer models refuse a forced tool ("tool_choice: tool is not supported"): let the model choose, the prompt asks for the tool.
        tools: [TOOL], tool_choice: { type: "auto" },
        messages: [{ role: "user", content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data } },
          { type: "text", text: `${prompt(today, weekday)}\n\nAntworte ausschließlich, indem du das Werkzeug ${TOOL.name} genau einmal aufrufst.` }
        ] }]
      })
    });
    if (!res.ok) {
      // The provider's error type and message never contain the key or the photo (e.g. "credit balance is too low").
      const err = await res.json().catch(() => null) as { error?: { type?: string; message?: string } } | null;
      const detail = `${err?.error?.type ?? ""}: ${(err?.error?.message ?? "").slice(0, 160)}`;
      console.error("[familyos] model call failed", { status: res.status, detail });
      throw new ModelError("upstream", res.status, detail);
    }
    const body = await res.json() as { content?: { type: string; input?: unknown }[] };
    const tool = body.content?.find(c => c.type === "tool_use");
    if (!tool) throw new ModelError("no_tool");
    return tool.input;
  } catch (e) {
    if (e instanceof ModelError) throw e;
    throw new ModelError((e as Error).name === "AbortError" ? "timeout" : "upstream");
  } finally { clearTimeout(timer); }
}
