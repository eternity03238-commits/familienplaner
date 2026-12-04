import type { Metadata } from "next";
import { KeyGenerator } from "./KeyGenerator.tsx";

export const metadata: Metadata = { title: "Schlüssel für Erinnerungen – familyOS", robots: { index: false } };
export default function Page() { return <KeyGenerator />; }
