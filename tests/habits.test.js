import test from "node:test";
import assert from "node:assert/strict";

import { isHabitDueOnDate, getExpectedCompletions } from "../src/utils/frequency.js";
import { getRangeSummary, calculateCompletionRate } from "../src/utils/statistics.js";
import { calculateCurrentStreak } from "../src/utils/streaks.js";
import { isHabitCompletedOnDate, getCompletedHabitCount } from "../src/utils/completions.js";

test("daily habits are due every day", () => {
  const habit = { createdAt: "2026-12-28", frequency: { type: "daily" } };
  assert.equal(isHabitDueOnDate(habit, "2026-12-28"), true);
  assert.equal(isHabitDueOnDate(habit, "2026-12-29"), true);
  assert.equal(getExpectedCompletions(habit, "2026-12-28", "2027-01-03"), 7);
});

test("specific-day schedules respect weekday numbers and start dates", () => {
  const habit = {
    createdAt: "2026-12-28",
    frequency: { type: "specific_days", days: [1, 3, 5] },
  };
  assert.equal(isHabitDueOnDate(habit, "2026-12-28"), true);
  assert.equal(isHabitDueOnDate(habit, "2026-12-29"), false);
  assert.equal(getExpectedCompletions(habit, "2026-12-28", "2027-01-03"), 3);
  assert.equal(getExpectedCompletions(habit, "2026-12-29", "2026-12-30"), 1);
});

test("completion summaries count actual records in the selected date range", () => {
  const habit = { id: 1, createdAt: "2026-12-28", frequency: { type: "daily" } };
  const completions = [
    { habitId: 1, date: "2026-12-28", completed: true },
    { habitId: 1, date: "2026-12-30", completed: true },
    { habitId: 1, date: "2027-01-01", completed: true },
  ];
  assert.deepEqual(
    getRangeSummary([habit], completions, "2026-12-28", "2026-12-30"),
    { completed: 2, expected: 3, rate: 67 },
  );
  assert.equal(isHabitCompletedOnDate(1, "2026-12-28", completions), true);
  assert.equal(getCompletedHabitCount([habit], completions, "2026-12-28"), 1);
});

test("completion rate handles empty and over-complete ranges safely", () => {
  assert.equal(calculateCompletionRate(0, 0), 0);
  assert.equal(calculateCompletionRate(4, 3), 100);
});

test("current daily streak counts consecutive completed dates", () => {
  const habit = { frequency: { type: "daily" } };
  assert.equal(
    calculateCurrentStreak(habit, ["2026-12-29", "2026-12-30"], "2026-12-30"),
    2,
  );
});
