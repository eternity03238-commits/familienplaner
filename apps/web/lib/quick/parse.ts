/**
 * "Schnell eintragen": turns a short German sentence into a draft event or task. Pure and deterministic
 * (no AI, no IO). The draft is always shown for confirmation and every field stays editable, so a wrong
 * guess never ends up in the calendar unseen (CLAUDE.md rule 9).
 *
 *   "Mia Freitag 15 Uhr Schwimmen"            → event for Mia, Friday 15:00–16:00
 *   "Ben Mathe-Hausaufgabe bis Donnerstag"    → task for Ben, due Thursday
 *   "Wir Samstag Oma besuchen"                → all-day family event
 */
export interface Child { id: string; name: string }
export interface QuickContext { children: Child[]; meId: string; now: Date }
export interface Draft {
  kind: "event" | "task";
  personId: string;
  forFamily: boolean;
  title: string;
  date: string | null;      // YYYY-MM-DD, Europe/Berlin
  start: string | null;     // HH:MM
  end: string | null;       // HH:MM
  allDay: boolean;
  /** Short German notes on what could not be recognised (shown, never blocking silently). */
  missing: string[];
}

export const TZ = "Europe/Berlin";
const WEEKDAYS = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
const WEEKDAY_SHORT: Record<string, number> = { so: 0, mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6 };
const MONTHS = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
const TASK_WORDS = /^(hausaufgaben?|aufgaben?|üben|lernen|vokabeln|abgeben|mitbringen|erledigen|referat|lesen|test|arbeitsblatt)$/;
const FAMILY_WORDS = new Set(["wir", "uns", "familie", "alle"]);
const ME_WORDS = new Set(["ich", "mich", "mir", "mein", "meine"]);
const FILLER = new Set(["am", "um", "von", "bis", "ab", "uhr", "für", "hat", "haben", "muss", "müssen", "soll", "sollen", "noch", "ist", "sind",
  "nächsten", "nächste", "nächster", "kommenden", "kommende", "diesen", "diese", "dieser", "den", "zum", "zur", "und", "-", "–"]);

/** Today's date in Berlin as YYYY-MM-DD. */
export function berlinToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay();
const pad = (n: number) => String(n).padStart(2, "0");

/** Berlin wall-clock time → UTC ISO string (DST-safe, no external library). */
export function berlinToUtc(ymd: string, hhmm: string): string {
  const [y, m, d] = ymd.split("-").map(Number), [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const offset = (t: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(t)).map(x => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t).toISOString();
}

export function addMinutes(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

function validDate(y: number, m: number, d: number) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Year for a day/month without year: this year, or next year if the date already passed. */
function inferYear(today: string, m: number, d: number) {
  const y = Number(today.slice(0, 4));
  return `${y}-${pad(m)}-${pad(d)}` < today ? y + 1 : y;
}

export function parseQuick(input: string, ctx: QuickContext): Draft {
  const today = berlinToday(ctx.now);
  const raw = input.replace(/\s+/g, " ").trim();
  // Split times like "15-17" or "15:30–17:00" into separate tokens around the dash.
  const tokens = raw.replace(/(\d)\s*[-–]\s*(\d)/g, "$1 – $2").split(" ").filter(Boolean);
  const used = new Set<number>();
  const low = (i: number) => tokens[i].toLowerCase().replace(/[,.!?;:]+$/, "");
  /** Like low() but keeps a trailing dot, which marks German dates ("3.12.", "5."). */
  const lowDot = (i: number) => tokens[i].toLowerCase().replace(/[,!?;:]+$/, "");
  const draft: Draft = { kind: "event", personId: ctx.meId, forFamily: false, title: "", date: null, start: null, end: null, allDay: false, missing: [] };

  // --- person
  const byName = new Map(ctx.children.map(c => [c.name.toLowerCase(), c] as const));
  let child: Child | undefined;
  tokens.forEach((_, i) => {
    const w = low(i);
    const c = byName.get(w) ?? (w.endsWith("s") ? byName.get(w.slice(0, -1)) : undefined);
    if (c && !child) { child = c; used.add(i); }
    else if (FAMILY_WORDS.has(w)) { draft.forFamily = true; used.add(i); }
    else if (ME_WORDS.has(w)) { used.add(i); }
  });
  if (child) { draft.personId = child.id; draft.forFamily = false; }

  // --- date
  let deadline = false;
  for (let i = 0; i < tokens.length && !draft.date; i++) {
    const w = low(i);
    const prev = i > 0 ? low(i - 1) : "";
    const mark = (n = 1) => { for (let k = 0; k < n; k++) used.add(i + k); if (prev === "bis") { deadline = true; used.add(i - 1); } if (["am", "ab"].includes(prev)) used.add(i - 1); };
    if (w === "heute") { draft.date = today; mark(); continue; }
    if (w === "morgen") { draft.date = addDays(today, 1); mark(); continue; }
    if (w === "übermorgen") { draft.date = addDays(today, 2); mark(); continue; }
    const wd = WEEKDAYS.indexOf(w) >= 0 ? WEEKDAYS.indexOf(w) : (WEEKDAY_SHORT[w] ?? -1);
    if (wd >= 0) {
      if (["nächsten", "nächste", "kommenden", "kommende"].includes(prev)) {
        // "nächsten Freitag" = the Friday of next week (Monday-based weeks, as in German calendars).
        const mondayIndex = (weekdayOf(today) + 6) % 7;
        draft.date = addDays(addDays(today, 7 - mondayIndex), (wd + 6) % 7); used.add(i - 1);
      } else {
        draft.date = addDays(today, (wd - weekdayOf(today) + 7) % 7);
      }
      mark(); continue;
    }
    const num = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})?$/.exec(lowDot(i));
    if (num) {
      const d = +num[1], m = +num[2], y = num[3] ? (num[3].length === 2 ? 2000 + +num[3] : +num[3]) : inferYear(today, m, d);
      if (validDate(y, m, d)) { draft.date = `${y}-${pad(m)}-${pad(d)}`; mark(); continue; }
    }
    const dayOnly = /^(\d{1,2})\.$/.exec(lowDot(i));
    if (dayOnly && i + 1 < tokens.length && MONTHS.includes(low(i + 1))) {
      const d = +dayOnly[1], m = MONTHS.indexOf(low(i + 1)) + 1, y = inferYear(today, m, d);
      if (validDate(y, m, d)) { draft.date = `${y}-${pad(m)}-${pad(d)}`; mark(2); continue; }
    }
  }

  // --- time ("15 Uhr", "15:30", "um 9", "von 15 bis 17 Uhr", "15 – 17 Uhr")
  const timeAt = (i: number): string | null => {
    if (i >= tokens.length || used.has(i) || /\.$/.test(lowDot(i))) return null;
    const w = low(i);
    const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(w);
    if (!m) return null;
    const h = +m[1], mi = m[2] ? +m[2] : 0;
    const prev = i > 0 ? low(i - 1) : "", next = i + 1 < tokens.length ? low(i + 1) : "";
    const looksLikeTime = m[2] !== undefined || next === "uhr" || ["um", "von", "ab", "bis", "–"].includes(prev) || next === "–";
    if (!looksLikeTime || h > 23 || mi > 59) return null;
    return `${pad(h)}:${pad(mi)}`;
  };
  for (let i = 0; i < tokens.length && !draft.start; i++) {
    const t = timeAt(i);
    if (!t) continue;
    draft.start = t; used.add(i);
    if (["um", "von", "ab"].includes(i > 0 ? low(i - 1) : "")) used.add(i - 1);
    let j = i + 1;
    if (j < tokens.length && low(j) === "uhr") { used.add(j); j++; }
    if (j < tokens.length && (low(j) === "bis" || low(j) === "–")) {
      const e = timeAt(j + 1);
      if (e && e > t) { draft.end = e; used.add(j); used.add(j + 1); if (j + 2 < tokens.length && low(j + 2) === "uhr") used.add(j + 2); }
    }
  }

  // --- kind
  const taskLike = tokens.some((_, i) => TASK_WORDS.test(low(i)) || /hausaufgabe/.test(low(i)));
  if (child && (taskLike || (deadline && !draft.start))) draft.kind = "task";

  // --- title from what is left
  const rest = tokens.filter((_, i) => !used.has(i) && !FILLER.has(low(i))).join(" ").replace(/^[,.:;\s]+|[,.:;\s]+$/g, "");
  draft.title = rest ? rest[0].toUpperCase() + rest.slice(1) : draft.kind === "task" ? "Aufgabe" : "Termin";

  if (draft.kind === "event") {
    if (draft.start && !draft.end) draft.end = addMinutes(draft.start, 60);
    draft.allDay = !draft.start;
    if (!draft.date) draft.missing.push("Tag fehlt, bitte auswählen.");
  } else {
    draft.start = null; draft.end = null; draft.allDay = true;
  }
  if (!rest) draft.missing.push("Bitte kurz beschreiben, worum es geht.");
  return draft;
}
