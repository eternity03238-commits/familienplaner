/** Text of the timer alarm notification (pure). Short, friendly, no school details beyond the task title. */
export function timerAlarmText(title: string): { title: string; body: string } {
  const t = title.trim().slice(0, 80) || "Deine Aufgabe";
  return { title: "⏰ Zeit um!", body: `${t} – geschafft? Dann tipp auf „Erledigt“. Sonst gönn dir 5 Minuten mehr.` };
}
