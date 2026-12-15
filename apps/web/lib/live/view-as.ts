"use client";
import { createContext, useContext } from "react";

/**
 * Eltern sehen die Kinderansicht nur an (Kinderansicht auf einem Eltern-Gerät): hier steht die Person des Kindes.
 * Dann wird nichts gespeichert; Daten kommen nur aus Abfragen, die Eltern ohnehin erlaubt sind (RLS).
 * Reine Darstellung – keine Berechtigung (CLAUDE.md: Rechte nur serverseitig).
 */
export const ViewAsChild = createContext<string | null>(null);
export const useViewAs = () => useContext(ViewAsChild);
