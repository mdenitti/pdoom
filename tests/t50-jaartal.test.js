import test from "node:test";
import assert from "node:assert/strict";
import { t50CalendarYear, t50TargetMs } from "../src/shared/risk-engine.js";

test("jaartal telt vanaf vandaag, niet vanaf 1 januari 2026", () => {
  const eindejaar = new Date(2026, 11, 30, 9, 0, 0);
  assert.equal(t50CalendarYear(7.4312, eindejaar), 2034);
  assert.equal(t50CalendarYear(6.3568, eindejaar), 2033);
  assert.equal(t50CalendarYear(7.4312, new Date(2026, 0, 2)), 2033);
});

test("de streefdatum is dezelfde als op de homepage", () => {
  const d = new Date(t50TargetMs(7.4312285909, new Date(2026, 11, 30, 9, 0, 0)));
  assert.deepEqual([d.getDate(), d.getMonth() + 1, d.getFullYear()], [5, 6, 2034]);
});
