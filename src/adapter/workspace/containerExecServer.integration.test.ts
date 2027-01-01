import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runContainerCommand } from "./containerExecServer";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "container-exec-run-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("runContainerCommand", () => {
  it.each([
    {
      name: "returns the exit code and both output streams",
      argv: ["sh", "-c", "echo out; echo err 1>&2; exit 3"],
      exitCode: 3,
      outputContains: ["out", "err"],
    },
    {
      name: "reports a missing program as exit 127",
      argv: ["no-such-program-for-container-exec-test"],
      exitCode: 127,
      outputContains: [],
    },
  ])("$name", async ({ argv, exitCode, outputContains }) => {
    const result = await runContainerCommand(argv, root, 10_000);

    expect(result.exitCode).toBe(exitCode);
    for (const text of outputContains) {
      expect(result.output).toContain(text);
    }
  });

  it("runs the command in the given working directory", async () => {
    const result = await runContainerCommand(["pwd"], root, 10_000);

    expect(result.exitCode).toBe(0);
    expect(result.output.trim()).toBe(root);
  });

  it("kills a command that exceeds its timeout and reports exit 124", async () => {
    const result = await runContainerCommand(["sleep", "30"], root, 200);

    expect(result.exitCode).toBe(124);
    expect(result.output).toContain("command timed out");
  });
});
