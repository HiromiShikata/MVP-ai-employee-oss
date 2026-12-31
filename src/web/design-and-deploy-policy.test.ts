import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("web design and deployment policies", () => {
  it("uses CSS variables for every color in web TSX source", async () => {
    const { glob } = await import("node:fs/promises");
    const files: string[] = [];
    for await (const file of glob("src/web/**/*.tsx")) {
      if (!file.includes(".test.") && !file.includes(".stories.")) {
        files.push(file);
      }
    }
    expect(files.length).toBeGreaterThan(0);
    const contents = await Promise.all(
      files.map((file) => readFile(file, "utf8")),
    );
    expect(contents.join("\n")).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(/i);
  });

  it("uses the deployed origin for the Cloudflare worker", async () => {
    const config = await readFile(
      new URL("../../wrangler.jsonc", import.meta.url),
      "utf8",
    );
    const appOrigin = config.match(/"APP_ORIGIN":\s*"([^"]+)"/)?.[1];
    expect(appOrigin).toBe(
      "https://mvp-ai-employee.web-proxy-script.workers.dev",
    );
  });
});
