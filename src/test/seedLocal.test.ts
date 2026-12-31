import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";

describe("local seed users", () => {
  it("seeds only the owner and super admin", () => {
    const directory = mkdtempSync(join(tmpdir(), "seed-local-test-"));
    const capture = join(directory, "seed.sql");
    const fakeNpx = join(directory, "npx");
    writeFileSync(
      fakeNpx,
      `#!/bin/sh
for argument in "$@"; do
  if [ "$previous" = "--file" ]; then cp "$argument" "$SEED_CAPTURE"; fi
  previous="$argument"
done
`,
      { mode: 0o700 },
    );

    try {
      execFileSync(process.execPath, ["scripts/seedLocal.ts"], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PATH: `${directory}${delimiter}${process.env.PATH ?? ""}`,
          SEED_CAPTURE: capture,
          SEED_PASSWORD: "password-for-test",
          SEED_OWNER_EMAIL: "owner@example.test",
          SEED_SUPER_ADMIN_EMAIL: "admin@example.test",
        },
        stdio: "pipe",
      });

      const users = readFileSync(capture, "utf8")
        .split("\n")
        .filter((statement) => statement.includes("INSERT INTO users"));
      expect(users).toHaveLength(2);
      expect(users.join("\n")).not.toContain("佐藤美咲");
      expect(users.join("\n")).not.toContain("sato");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
