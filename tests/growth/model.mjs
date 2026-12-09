import assert from "node:assert/strict";
import test from "node:test";
import { attendanceCounts, gradeComparison, gradeValue } from "../../src/features/growth/model.ts";

const term = (semester, branch = "COMP", result) => ({ enrollment: { semester, branch }, result });
const grade = (sgpa, scale = "10") => ({ sgpa, sgpa_scale_max: scale });

test("compares the same official GPA measure across adjacent terms in the same branch and scale", () => {
  const first = term(1, "COMP", { ...grade("7.25"), cgpa: "7.00", cgpa_scale_max: "10" });
  const next = term(2, "COMP", { ...grade("8", "10.0"), cgpa: "7.50", cgpa_scale_max: "10" });
  assert.deepEqual(gradeComparison(first, next, "sgpa"), {
    first: { value: 7.25, scale: 10, label: "7.25 / 10" },
    second: { value: 8, scale: 10, label: "8 / 10.0" },
    change: 0.75,
  });
  assert.equal(gradeComparison(first, next, "cgpa")?.change, 0.5);
  assert.equal(gradeComparison(next, term(3, "COMP", grade("6")), "sgpa")?.change, -2);
});

test("suppresses comparisons across repeated or skipped semesters, branches, scales and missing measures", () => {
  const first = term(1, "COMP", grade("7"));
  for (const next of [
    undefined, term(1, "COMP", grade("8")), term(3, "COMP", grade("8")),
    term(2, "IT", grade("8")), term(2, "COMP", grade("3.2", "4")), term(2),
    term(2, "COMP", { cgpa: "8", cgpa_scale_max: "10" }),
  ]) {
    assert.equal(gradeComparison(first, next, "sgpa"), null);
  }
});

test("preserves genuine zero GPA and rejects absent or out-of-scale values", () => {
  assert.equal(gradeValue(grade("0"), "sgpa")?.value, 0);
  for (const row of [undefined, grade(null), grade(""), grade("11"), grade("0", "0"), grade("7", null)]) {
    assert.equal(gradeValue(row, "sgpa"), null);
  }
});

test("attendance sums released session counts and distinguishes zero expected and invalid totals", () => {
  const counts = (attended, expected) => ({ attended_sessions: attended, total_sessions: expected });
  assert.deepEqual(attendanceCounts([counts(1, 2), counts(8, 8)]), { attended: 9, expected: 10 });
  assert.deepEqual(attendanceCounts([counts(0, 0)]), { attended: 0, expected: 0 });
  assert.deepEqual(attendanceCounts([counts(0, 2)]), { attended: 0, expected: 2 });
  assert.equal(attendanceCounts([counts(1, 0)]), null);
  assert.equal(attendanceCounts([counts(null, 3)]), null);
});
