import type { MetadataRoute } from "next";

// Metadata route: Next serves it at <basePath>/manifest.webmanifest and links it automatically.
// Relative start_url/scope keep the PWA inside the deployment path (localhost or GitHub Pages subpath).
export const dynamic = "force-static";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "familyOS",
    short_name: "familyOS",
    description: "Privater Familienplaner für Termine, Aufgaben und Missionen",
    lang: "de",
    start_url: ".",
    scope: ".",
    display: "standalone",
    background_color: "#0B0E1D",
    theme_color: "#0B0E1D",
    // Versioned folder: iPhones cache icons per address; a new folder (v3, …) forces the new icon. Relative paths
    // keep the GitHub Pages subpath working.
    icons: [
      { src: "icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "brand/v2/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "brand/v2/icon-512.png", sizes: "512x512", type: "image/png" }
    ]
  };
}
