import assert from "node:assert/strict";
import test from "node:test";
import { completedActivities, earlierPractice, journeyDay, timeline } from "../../src/features/journey/model.ts";

test("orders milestones across terms and leaves records without a date undated", () => {
  const items = [
    { key: "first-semester", date: "2025-06-05" }, { key: "saved-project", date: null },
    { key: "second-semester", date: "2025-12-08" }, { key: "result", date: "2025-11-15" },
  ];
  assert.deepEqual(timeline(items).map(({ key }) => key), ["second-semester", "result", "first-semester", "saved-project"]);
  assert.equal(journeyDay("2025-12-08T19:00:00Z"), "2025-12-09");
  assert.equal(journeyDay("2025-12-08"), "2025-12-08");
  assert.equal(journeyDay("unknown"), null);
});

test("uses only recorded completion before the benchmark and matches both subject name and code", () => {
  const task = { subjectCode: "NET101", subjectName: "Networks", status: "completed" };
  const previous = { ...task, id: "old", completedAt: "2025-06-08T07:00:00Z" };
  const plans = [{ tasks: [previous] }, { tasks: [
    { ...task, id: "later", completedAt: "2025-12-10T07:00:00Z" },
    { ...task, id: "same-indian-day", completedAt: "2025-12-08T19:00:00Z" },
    { ...task, id: "different-subject", subjectName: "Database Systems", completedAt: "2025-12-08T07:00:00Z" },
    { ...task, id: "undone", status: "planned", completedAt: null },
    { ...task, id: "missing-date", completedAt: null },
  ] }];
  const completed = completedActivities(plans);
  assert.deepEqual(completed.map(({ id }) => id), ["later", "same-indian-day", "different-subject", "old"]);
  assert.deepEqual(earlierPractice({ ...task, benchmark: { assessedOn: "2025-12-09" } }, completed), previous);
  assert.equal(earlierPractice({ ...task, benchmark: null }, completed), undefined);
});
