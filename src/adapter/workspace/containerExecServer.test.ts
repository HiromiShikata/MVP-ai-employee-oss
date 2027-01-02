import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  CONTAINER_COMMAND_DEFAULT_TIMEOUT_MS,
  CONTAINER_COMMAND_MAX_TIMEOUT_MS,
  containerTimeoutMsOf,
  containerWorkPathOf,
} from "./containerExecProtocol";
import {
  handleContainerRequest,
  parseContainerExecRequest,
} from "./containerExecServer";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "container-exec-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("containerWorkPathOf", () => {
  it.each([
    { relativePath: "value.txt", expected: "/work/value.txt" },
    { relativePath: "src/app/index.ts", expected: "/work/src/app/index.ts" },
    { relativePath: "..a/b.txt", expected: "/work/..a/b.txt" },
  ])(
    "maps $relativePath inside the work directory",
    ({ relativePath, expected }) => {
      expect(containerWorkPathOf(relativePath)).toBe(expected);
    },
  );

  it.each([
    { relativePath: "" },
    { relativePath: "/etc/passwd" },
    { relativePath: "../secret" },
    { relativePath: "src/../../secret" },
    { relativePath: "src\\..\\secret" },
  ])("rejects $relativePath outside the work directory", ({ relativePath }) => {
    expect(() => containerWorkPathOf(relativePath)).toThrow(
      "作業の場所の外は指定できません",
    );
  });
});

describe("containerTimeoutMsOf", () => {
  it.each([
    { requested: null, expected: CONTAINER_COMMAND_DEFAULT_TIMEOUT_MS },
    { requested: 1000, expected: 1000 },
    {
      requested: CONTAINER_COMMAND_MAX_TIMEOUT_MS * 10,
      expected: CONTAINER_COMMAND_MAX_TIMEOUT_MS,
    },
  ])(
    "bounds a requested timeout of $requested to $expected",
    ({ requested, expected }) => {
      expect(containerTimeoutMsOf(requested)).toBe(expected);
    },
  );
});

describe("parseContainerExecRequest", () => {
  it.each([
    {
      value: { argv: ["npm", "test"] },
      expected: { argv: ["npm", "test"], timeoutMs: null },
    },
    {
      value: { argv: ["ls"], timeoutMs: 500 },
      expected: { argv: ["ls"], timeoutMs: 500 },
    },
    {
      value: { argv: ["ls"], timeoutMs: -1 },
      expected: { argv: ["ls"], timeoutMs: null },
    },
  ])("parses $value", ({ value, expected }) => {
    expect(parseContainerExecRequest(value)).toEqual(expected);
  });

  it.each([
    { value: null },
    { value: { argv: "ls" } },
    { value: { argv: [] } },
    { value: { argv: ["ls", 1] } },
    { value: { argv: [""] } },
  ])("rejects $value", ({ value }) => {
    expect(() => parseContainerExecRequest(value)).toThrow();
  });
});

describe("handleContainerRequest file routes", () => {
  it("reports health without touching the work directory", async () => {
    const result = await handleContainerRequest("GET", "/health", "", root);

    expect(result).toEqual({ status: 200, payload: { ready: true } });
  });

  it("writes a file under the work root and reads it back", async () => {
    const written = await handleContainerRequest(
      "POST",
      "/write",
      JSON.stringify({ path: "notes/value.txt", content: "value = ok" }),
      root,
    );
    const read = await handleContainerRequest(
      "POST",
      "/read",
      JSON.stringify({ path: "notes/value.txt" }),
      root,
    );

    expect(written.status).toBe(200);
    expect(read).toEqual({ status: 200, payload: { content: "value = ok" } });
    expect(readFileSync(join(root, "notes", "value.txt"), "utf8")).toBe(
      "value = ok",
    );
  });

  it("answers 404 for a missing file", async () => {
    const result = await handleContainerRequest(
      "POST",
      "/read",
      JSON.stringify({ path: "missing.txt" }),
      root,
    );

    expect(result.status).toBe(404);
  });

  it.each([
    {
      method: "POST",
      path: "/read",
      body: JSON.stringify({ path: "../outside" }),
    },
    {
      method: "POST",
      path: "/write",
      body: JSON.stringify({ path: "/abs", content: "x" }),
    },
    { method: "POST", path: "/write", body: JSON.stringify({ path: "a.txt" }) },
    { method: "POST", path: "/read", body: "not json" },
    { method: "GET", path: "/read", body: "" },
    { method: "POST", path: "/unknown", body: "{}" },
  ])("rejects $method $path $body", async ({ method, path, body }) => {
    const result = await handleContainerRequest(method, path, body, root);

    expect([400, 404]).toContain(result.status);
    expect(existsSync(join(root, "..", "outside"))).toBe(false);
    expect(existsSync(join(root, "abs"))).toBe(false);
  });
});
