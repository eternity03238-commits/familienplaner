/** One concrete tip for a parent when a child asks for help with a task (no AI, by task type). */
import { learning } from "@familyos/planning";

export function parentTip(taskTitle: string): string {
  const type = learning.classify({ title: taskTitle });
  const TIP: Partial<Record<learning.TaskType, string>> = {
    math: "Tipp: Lass dir den Rechenweg erklären, bevor du hilfst.", nonfiction: "Tipp: Frag, worum es im Text geht – in einem Satz.",
    vocabulary: "Tipp: Frag fünf Wörter ab, eins nach dem anderen.", presentation: "Tipp: Lass dir die erste Minute des Referats erzählen.",
    essay: "Tipp: Lass dir die Gliederung zeigen, nicht den ganzen Text.", exam: "Tipp: Frag, welches Thema am schwersten ist, und übt nur das kurz.",
  };
  return TIP[type] ?? "Tipp: Frag zuerst, was schon klappt.";
}
