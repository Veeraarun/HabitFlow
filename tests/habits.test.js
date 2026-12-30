import test from "node:test";
import assert from "node:assert/strict";

import { isHabitDueOnDate, getExpectedCompletions } from "../src/utils/frequency.js";
import { getRangeSummary, calculateCompletionRate } from "../src/utils/statistics.js";
import { calculateCurrentStreak } from "../src/utils/streaks.js";
import { isHabitCompletedOnDate, getCompletedHabitCount } from "../src/utils/completions.js";
import { getDueReminderHabits, getReminderKey, isReminderDue } from "../src/utils/reminders.js";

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

test("reminders respect their scheduled minute and short grace window", () => {
  assert.equal(isReminderDue("19:59", "20:00"), false);
  assert.equal(isReminderDue("20:00", "20:00"), true);
  assert.equal(isReminderDue("20:02", "20:00"), true);
  assert.equal(isReminderDue("20:03", "20:00"), false);
  assert.equal(isReminderDue("invalid", "20:00"), false);
});

test("reminders skip completed, inactive, unscheduled and already-notified habits", () => {
  const habit = {
    id: 7,
    name: "Read",
    active: true,
    createdAt: "2026-12-28",
    frequency: { type: "specific_days", days: [1, 3] },
    reminder: { enabled: true, time: "20:00" },
  };
  const base = {
    habits: [habit],
    completions: [],
    reminderRecords: [],
    dateString: "2026-12-28",
    currentHHMM: "20:01",
  };

  assert.equal(getDueReminderHabits(base).length, 1);
  assert.equal(
    getDueReminderHabits({
      ...base,
      completions: [{ habitId: 7, date: "2026-12-28", completed: true }],
    }).length,
    0,
  );
  assert.equal(
    getDueReminderHabits({ ...base, dateString: "2026-12-29" }).length,
    0,
  );
  assert.equal(
    getDueReminderHabits({
      ...base,
      reminderRecords: [{ key: getReminderKey(7, "2026-12-28", "20:00") }],
    }).length,
    0,
  );
  assert.equal(
    getDueReminderHabits({
      ...base,
      habits: [{ ...habit, active: false }],
    }).length,
    0,
  );
});
