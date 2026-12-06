import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource/patrick-hand/latin-400.css";
import "@fontsource/patrick-hand/latin-ext-400.css";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/fredoka";
import "./tokens.css";
import "./styles.css";
import "./art-v3.css";
import "./collage.css";
import { PrefsProvider } from "../components/Prefs.tsx";

export const metadata: Metadata = {
  title: "familyOS",
  description: "Privater Familienplaner – technischer Stand mit Designvorschau (Beispieldaten)",
  robots: { index: false, follow: false }, // demo build: never indexed
  appleWebApp: { capable: true, title: "familyOS", statusBarStyle: "default" }
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F4F5F9" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de" data-fo-theme="light"><body><PrefsProvider>{children}</PrefsProvider></body></html>;
}
