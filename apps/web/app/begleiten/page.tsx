import type { Metadata } from "next";
import { Accompany } from "../../components/live/Accompany.tsx";
export const metadata: Metadata = { title: "Kind begleiten · familyOS", robots: { index: false, follow: false } };
export default function Page() { return <Accompany />; }
