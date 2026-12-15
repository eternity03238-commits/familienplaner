/** POST /api/push/request {task} — a child just asked a parent; the database checks it and names the parent (once). */
import { z } from "zod";
import { adminClient, json } from "../../../../lib/server/admin.ts";
import { serverEnv } from "../../../../lib/server/env.ts";
import { sendTo } from "../../../../lib/server/push.ts";
import { userClient } from "../userclient.ts";
export const runtime = "nodejs";
const Body = z.object({ task: z.uuid() });
export async function POST(req: Request): Promise<Response> {
  const env = serverEnv();
  if (!env?.push) return json(200, { skipped: "not_configured" });
  const user = userClient(env, req);
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!user || !body.success) return json(400, { code: "bad_request" });
  const n = await user.rpc("request_notice", { p_task: body.data.task });
  const row = (n.data as { target: string; from_name: string; title: string; due_on: string | null }[] | null)?.[0];
  if (n.error || !row) return json(403, { code: "forbidden" });
  const due = row.due_on ? ` · bis ${new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${row.due_on}T12:00:00Z`))}` : "";
  await sendTo(adminClient(env), env.push, row.target, { title: `Bitte von ${row.from_name}`, body: `${row.title}${due}`, url: "/", tag: "request" });
  return json(200, { ok: true });
}
