import assert from "node:assert/strict";
import test from "node:test";
import { academicToday, semesterRoadmap, stages, weeklyPlan } from "../../src/features/progression/model.ts";

const subjects = [{ code: "A", name: "First subject" }, { code: "B", name: "Second subject" }];

test("the academic date uses IST across midnight", () => {
  assert.equal(academicToday(new Date("2026-12-08T18:29:59Z")), "2026-12-08");
  assert.equal(academicToday(new Date("2026-12-08T18:30:00Z")), "2026-12-09");
});

test("the roadmap covers every week and selects the week of the enrollment date", () => {
  const roadmap = semesterRoadmap("2026-12-01", "2026-12-17", subjects, "2026-12-09");
  assert.equal(roadmap.currentWeek, 2);
  assert.equal(roadmap.totalWeeks, 3);
  assert.deepEqual(stages(roadmap.totalWeeks).map(({ first, last, objective }) => [first, last, objective]), [
    [1, 1, "review"], [2, 2, "practice"], [3, 3, "mixed"],
  ]);
  assert.equal(semesterRoadmap("2026-12-01", "2026-12-17", subjects, "2026-11-30").currentWeek, 1);
});

test("weekly activities cover every registered subject and stay within a partial final week", () => {
  const roadmap = semesterRoadmap("2026-12-01", "2026-12-17", subjects, "2026-12-16");
  const plan = weeklyPlan(roadmap, 3);
  assert.equal(plan.first, "2026-12-15");
  assert.equal(plan.last, "2026-12-16");
  assert.deepEqual(plan.tasks.map(({ code, date, objective }) => [code, date, objective]), [
    ["A", "2026-12-15", "review"], ["B", "2026-12-16", "practice"],
  ]);
  assert.deepEqual(weeklyPlan(roadmap, 2).tasks.map(({ code }) => code), ["B", "A"]);
  for (const invalid of [0, 1.5, 4]) assert.equal(weeklyPlan(roadmap, invalid), null);
});

test("a one-day placement stays within its one verified study date", () => {
  const roadmap = semesterRoadmap("2026-12-01", "2026-12-02", subjects, "2026-12-01");
  assert.equal(stages(roadmap.totalWeeks).length, 1);
  assert.deepEqual(weeklyPlan(roadmap, 1).tasks.map(({ date }) => date), ["2026-12-01", "2026-12-01"]);
});
