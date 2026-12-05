/** Asset paths must respect GitHub Pages' project basePath. Never interpolate untrusted filenames. */
const BASE = process.env.NEXT_PUBLIC_ASSET_BASE ?? "";
const SAFE = /^((observatory-(dusk|night)|volcano-expedition)-(mobile|wide)\.(avif|webp)|parent\/parent-(hero-evening-1200|all-done-240|free-day-240)\.webp)$/;
export function artUrl(file: string): string {
  if (!SAFE.test(file)) throw new Error("Unrecognized FamilyOS art asset: " + file);
  return BASE + "/art/v3/" + file;
}
/** Original raster art is on by default since the 12 verified exports are committed; set NEXT_PUBLIC_FAMILYOS_V3_ART=0 to fall back to the SVG stand-ins. */
export const ART_ENABLED = process.env.NEXT_PUBLIC_FAMILYOS_V3_ART !== "0";

/** GitHub-native vector scenes: always available, no external download. */
const SCENES = new Set(["observatory-dusk","observatory-night","volcano-expedition"]);
export const GITHUB_SCENES_AVAILABLE = true;
export function vectorSceneUrl(scene: string): string {
  if (!SCENES.has(scene)) throw new Error("Unknown scene: " + scene);
  return BASE + "/art/v3/" + scene + ".svg";
}

/** The approved 3D app icon as the small brand mark (fixed file, basePath-aware). */
export const BRAND_MARK_URL = BASE + "/brand/v3/mark-96.png";

/** The four shapes of the original 3D icon as separate layers (cut from docs/design/brand/familyos-app-icon-3d.png). */
export type TaktLayer = "violet" | "lilac" | "coral" | "tangerine";
export const taktLayerUrl = (c: TaktLayer) => `${BASE}/brand/v3/takt/${c}-600.webp`;
