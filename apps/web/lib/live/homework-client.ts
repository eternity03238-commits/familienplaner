"use client";
/** Client side of ADR-0009: shrink the photo on the device, send it once, get proposals back. */
import { getSupabase } from "../supabase/browser.ts";

export interface Proposal { title: string; dueOn: string | null; details?: string | null; isEvent?: boolean }
export type PhotoResult = { ok: true; proposals: Proposal[]; note: string | null } | { ok: false; message: string };

/** Longest side 1600 px, JPEG ~0.8: readable handwriting, well below upload limits, strips EXIF (incl. location). */
export async function shrinkPhoto(file: File, max = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

export async function readHomeworkPhoto(file: File): Promise<PhotoResult> {
  if (!file.type.startsWith("image/")) return { ok: false, message: "Bitte ein Foto wählen." };
  const token = (await getSupabase()?.auth.getSession())?.data.session?.access_token;
  if (!token) return { ok: false, message: "Bitte neu anmelden." };
  let image: string;
  try { image = await shrinkPhoto(file); } catch { return { ok: false, message: "Das Foto konnte nicht geöffnet werden. Bitte ein anderes wählen." }; }
  try {
    const res = await fetch("/api/ai/homework", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ image }) });
    const data = await res.json().catch(() => ({})) as { proposals?: Proposal[]; note?: string | null; error?: string };
    if (!res.ok) return { ok: false, message: data.error ?? "Das hat nicht geklappt. Bitte noch einmal versuchen." };
    return { ok: true, proposals: data.proposals ?? [], note: data.note ?? null };
  } catch { return { ok: false, message: "Keine Verbindung. Bitte Internet prüfen." }; }
}
