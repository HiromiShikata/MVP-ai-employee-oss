import { describe, expect, it } from "vitest";
import {
  nextAlarmDelayMsAfterRun,
  RETRY_DELAY_MS,
  WATCHDOG_MS_DEFAULT,
  watchdogMsOf,
} from "./employeeRunnerSchedule";

describe("watchdogMsOf", () => {
  it.each([
    { configured: undefined, expected: WATCHDOG_MS_DEFAULT },
    { configured: "4000", expected: 4000 },
    { configured: "0", expected: WATCHDOG_MS_DEFAULT },
    { configured: "-5", expected: WATCHDOG_MS_DEFAULT },
    { configured: "not a number", expected: WATCHDOG_MS_DEFAULT },
  ])(
    "returns $expected for configured value $configured",
    ({ configured, expected }) => {
      expect(watchdogMsOf(configured)).toBe(expected);
    },
  );
});

describe("nextAlarmDelayMsAfterRun", () => {
  it.each([
    {
      name: "a finished run with no wake needs no alarm",
      input: { failed: false, wakeRequested: false },
      expected: null,
    },
    {
      name: "a finished run with a wake during it is followed at once",
      input: { failed: false, wakeRequested: true },
      expected: 0,
    },
    {
      name: "a failed run is retried after the retry delay",
      input: { failed: true, wakeRequested: false },
      expected: RETRY_DELAY_MS,
    },
    {
      name: "a failed run is retried after the retry delay even when woken",
      input: { failed: true, wakeRequested: true },
      expected: RETRY_DELAY_MS,
    },
  ])("$name", ({ input, expected }) => {
    expect(nextAlarmDelayMsAfterRun(input)).toBe(expected);
  });
});
