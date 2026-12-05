import test from "node:test";
import assert from "node:assert/strict";
import { missedText } from "../apps/web/lib/push/missed.ts";

test("missed-tasks notice: per child, short, nothing when all done", () => {
  assert.equal(missedText([]), null);
  const t = missedText([
    { child_name: "Friedrich", title: "Dehnübungen", is_routine: true },
    { child_name: "Friedrich", title: "Mathe S. 34", is_routine: false },
    { child_name: "Letti", title: "Lesen", is_routine: true }])!;
  assert.equal(t.title, "Heute nicht geschafft (3)");
  assert.equal(t.body, "Friedrich: Dehnübungen, Mathe S. 34 · Letti: Lesen");
  const many = missedText(Array.from({ length: 6 }, (_, i) => ({ child_name: "F", title: `A${i}`, is_routine: false })))!;
  assert.match(many.body, /und 2 weitere$/);
});
