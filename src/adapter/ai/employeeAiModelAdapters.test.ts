import { readFileSync, writeFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AnthropicEmployeeAiModel } from "./anthropicEmployeeAiModel";
import {
  CodexExecEmployeeAiModel,
  type CodexRunner,
  codexCostYenOf,
  codexUsageOf,
} from "./codexExecEmployeeAiModel";
import { OpenAiEmployeeAiModel } from "./openAiEmployeeAiModel";

type Recorded = {
  method: string;
  path: string;
  headers: IncomingMessage["headers"];
  body: unknown;
};

let server: Server;
let baseUrl: string;
let recorded: Recorded[];
let respond: (request: Recorded) => { status: number; body: unknown };

beforeEach(async () => {
  recorded = [];
  respond = () => ({ status: 500, body: {} });
  server = createServer(
    (request: IncomingMessage, response: ServerResponse) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const entry: Recorded = {
          method: request.method ?? "",
          path: request.url ?? "",
          headers: request.headers,
          body:
            chunks.length > 0
              ? JSON.parse(Buffer.concat(chunks).toString("utf8"))
              : null,
        };
        recorded.push(entry);
        const reply = respond(entry);
        response.writeHead(reply.status, {
          "content-type": "application/json",
        });
        response.end(JSON.stringify(reply.body));
      });
    },
  );
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("OpenAiEmployeeAiModel", () => {
  it("sends the prompt to the responses endpoint and returns the text, tokens and rounded-up cost", async () => {
    respond = () => ({
      status: 200,
      body: {
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: "changed the file" }],
          },
        ],
        usage: { input_tokens: 10, output_tokens: 5 },
      },
    });
    const model = new OpenAiEmployeeAiModel({
      apiKey: "test-key",
      baseUrl,
      providerModelId: "provider-luna",
      price: flatPrice(100, 200),
    });
    const reply = await model.complete({
      modelName: "gpt-6-luna",
      purpose: "work",
      prompt: "fix it",
      workingDirectory: null,
      outputSchema: null,
    });
    expect(recorded[0]).toMatchObject({
      method: "POST",
      path: "/v1/responses",
      body: { model: "provider-luna", input: "fix it" },
    });
    expect(recorded[0]?.headers.authorization).toBe("Bearer test-key");
    expect(reply).toEqual({
      text: "changed the file",
      inputTokens: 10,
      cachedInputTokens: 0,
      outputTokens: 5,
      costYen: 1,
    });
  });

  it("throws with the status when the endpoint refuses, instead of returning an empty answer", async () => {
    respond = () => ({
      status: 429,
      body: { error: { message: "rate limited" } },
    });
    const model = new OpenAiEmployeeAiModel({
      apiKey: "test-key",
      baseUrl,
      providerModelId: "provider-luna",
      price: flatPrice(1, 1),
    });
    await expect(
      model.complete({
        modelName: "gpt-6-luna",
        purpose: "work",
        prompt: "x",
        workingDirectory: null,
        outputSchema: null,
      }),
    ).rejects.toThrow(/429/);
  });
});

describe("AnthropicEmployeeAiModel", () => {
  it("sends the prompt to the messages endpoint and returns the text and tokens", async () => {
    respond = () => ({
      status: 200,
      body: {
        content: [{ type: "text", text: '{"passed": true, "findings": []}' }],
        usage: { input_tokens: 20, output_tokens: 4 },
      },
    });
    const model = new AnthropicEmployeeAiModel({
      apiKey: "anthropic-test-key",
      baseUrl,
      providerModelId: "provider-sonnet",
      price: flatPrice(1000, 1000),
    });
    const reply = await model.complete({
      modelName: "claude-sonnet-5.6",
      purpose: "review",
      prompt: "review it",
      workingDirectory: null,
      outputSchema: null,
    });
    expect(recorded[0]).toMatchObject({
      method: "POST",
      path: "/v1/messages",
      body: {
        model: "provider-sonnet",
        messages: [{ role: "user", content: "review it" }],
      },
    });
    expect(recorded[0]?.headers["x-api-key"]).toBe("anthropic-test-key");
    expect(reply.text).toBe('{"passed": true, "findings": []}');
    expect([reply.inputTokens, reply.outputTokens, reply.costYen]).toEqual([
      20, 4, 1,
    ]);
  });
});

const CODEX_USAGE_STDOUT = `${JSON.stringify({ type: "thread.started" })}\n${JSON.stringify({ type: "turn.completed", usage: { input_tokens: 1200, cached_input_tokens: 0, output_tokens: 300 } })}\n`;
function flatPrice(input: number, output: number) {
  return {
    shortContextLimitTokens: 272000,
    short: { input, cachedInput: 0, output },
    long: { input, cachedInput: 0, output },
  };
}

describe("codexUsageOf and codexCostYenOf", () => {
  it("reads the usage of the turn.completed event and ignores other lines", () => {
    expect(codexUsageOf(CODEX_USAGE_STDOUT)).toEqual({
      inputTokens: 1200,
      cachedInputTokens: 0,
      outputTokens: 300,
    });
  });

  it("returns null when no turn.completed event carries usage", () => {
    expect(codexUsageOf('not json\n{"type":"turn.completed"}\n')).toBeNull();
  });

  it.each([
    {
      name: "a price of yen per million input and output tokens",
      usage: {
        inputTokens: 1000000,
        cachedInputTokens: 0,
        outputTokens: 500000,
      },
      price: flatPrice(100, 200),
      expected: 200,
    },
    {
      name: "cached input charged at the cached rate, and the long rate above the short limit",
      usage: {
        inputTokens: 300000,
        cachedInputTokens: 100000,
        outputTokens: 0,
      },
      price: {
        shortContextLimitTokens: 272000,
        short: { input: 10, cachedInput: 1, output: 0 },
        long: { input: 20, cachedInput: 2, output: 0 },
      },
      expected: 5,
    },
    {
      name: "no price, so the cost is zero",
      usage: {
        inputTokens: 1000000,
        cachedInputTokens: 0,
        outputTokens: 500000,
      },
      price: null,
      expected: 0,
    },
  ])("prices the usage with $name", ({ usage, price, expected }) => {
    expect(codexCostYenOf(usage, price)).toBe(expected);
  });
});

describe("CodexExecEmployeeAiModel", () => {
  function codexWith(environment: string, runner: CodexRunner) {
    return new CodexExecEmployeeAiModel({
      environment,
      codexModelId: "gpt-6-luna",
      run: runner,
    });
  }

  it("refuses to start outside the local environment and never calls the runner", async () => {
    const calls: string[][] = [];
    const runner: CodexRunner = async (args) => {
      calls.push(args);
      return { exitCode: 0, stderr: "" };
    };
    await expect(
      codexWith("production", runner).complete({
        modelName: "gpt-6-luna",
        purpose: "work",
        prompt: "x",
        workingDirectory: "/tmp/work",
        outputSchema: null,
      }),
    ).rejects.toThrow(/local/);
    expect(calls).toEqual([]);
  });

  it("runs codex exec in the working directory with the prompt on stdin and reads the last message", async () => {
    let stdinSeen = "";
    const runner: CodexRunner = async (args, stdin) => {
      stdinSeen = stdin;
      const outputIndex = args.indexOf("--output-last-message");
      const outputPath = args[outputIndex + 1];
      if (outputPath === undefined) {
        throw new Error("no output path");
      }
      const { writeFileSync } = await import("node:fs");
      writeFileSync(outputPath, "the final answer");
      return { exitCode: 0, stdout: CODEX_USAGE_STDOUT, stderr: "" };
    };
    const reply = await codexWith("local", runner).complete({
      modelName: "gpt-6-luna",
      purpose: "work",
      prompt: "fix the failing check",
      workingDirectory: "/tmp/work",
      outputSchema: null,
    });
    expect(stdinSeen).toBe("fix the failing check");
    expect(reply).toEqual({
      text: "the final answer",
      inputTokens: 1200,
      cachedInputTokens: 0,
      outputTokens: 300,
      costYen: 0,
    });
  });

  it("refuses a run whose codex output carries no usage, instead of recording zero", async () => {
    const runner: CodexRunner = async (args) => {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(
        args[args.indexOf("--output-last-message") + 1] ?? "",
        "ok",
      );
      return { exitCode: 0, stdout: "", stderr: "" };
    };
    await expect(
      codexWith("local", runner).complete({
        modelName: "gpt-6-luna",
        purpose: "work",
        prompt: "x",
        workingDirectory: "/tmp/work",
        outputSchema: null,
      }),
    ).rejects.toThrow(/使用量/);
  });

  it("builds the exec arguments for the working directory and the codex model", async () => {
    let argsSeen: string[] = [];
    const runner: CodexRunner = async (args) => {
      argsSeen = args;
      const outputPath = args[args.indexOf("--output-last-message") + 1] ?? "";
      const { writeFileSync } = await import("node:fs");
      writeFileSync(outputPath, "ok");
      return { exitCode: 0, stdout: CODEX_USAGE_STDOUT, stderr: "" };
    };
    await codexWith("local", runner).complete({
      modelName: "gpt-6-luna",
      purpose: "work",
      prompt: "x",
      workingDirectory: "/tmp/work",
      outputSchema: null,
    });
    expect(argsSeen.slice(0, 2)).toEqual(["exec", "-m"]);
    expect(argsSeen[argsSeen.indexOf("-m") + 1]).toBe("gpt-6-luna");
    expect(argsSeen[argsSeen.indexOf("-C") + 1]).toBe("/tmp/work");
    expect(argsSeen).toContain("--dangerously-bypass-approvals-and-sandbox");
    expect(argsSeen[argsSeen.length - 1]).toBe("-");
  });

  it("throws with stderr when codex exits non-zero", async () => {
    const runner: CodexRunner = async () => ({
      exitCode: 2,
      stderr: "model not found",
    });
    await expect(
      codexWith("local", runner).complete({
        modelName: "gpt-6-luna",
        purpose: "work",
        prompt: "x",
        workingDirectory: "/tmp/work",
        outputSchema: null,
      }),
    ).rejects.toThrow(/model not found/);
  });
});

const REPLY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["passed"],
  properties: { passed: { type: "boolean" } },
};

describe("structured replies", () => {
  it("asks OpenAI for a json_schema reply in strict mode, and reads the cached input tokens", async () => {
    respond = () => ({
      status: 200,
      body: {
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: '{"passed":true}' }],
          },
        ],
        usage: {
          input_tokens: 1000,
          input_tokens_details: { cached_tokens: 400 },
          output_tokens: 10,
        },
      },
    });
    const model = new OpenAiEmployeeAiModel({
      apiKey: "test-key",
      baseUrl,
      providerModelId: "gpt-6-luna",
      price: {
        shortContextLimitTokens: 272000,
        short: { input: 1000, cachedInput: 100, output: 2000 },
        long: { input: 1000, cachedInput: 100, output: 2000 },
      },
    });
    const reply = await model.complete({
      modelName: "gpt-6-luna",
      purpose: "review",
      prompt: "review it",
      workingDirectory: null,
      outputSchema: REPLY_SCHEMA,
    });
    expect(recorded[0]?.body).toMatchObject({
      text: {
        format: {
          type: "json_schema",
          name: "employee_reply",
          schema: REPLY_SCHEMA,
          strict: true,
        },
      },
    });
    expect(reply).toMatchObject({
      text: '{"passed":true}',
      inputTokens: 1000,
      cachedInputTokens: 400,
      outputTokens: 10,
      costYen: Math.ceil((600 * 1000 + 400 * 100 + 10 * 2000) / 1000000),
    });
  });

  it("forces Anthropic to answer through one tool whose input schema is the reply schema", async () => {
    respond = () => ({
      status: 200,
      body: {
        content: [
          {
            type: "tool_use",
            name: "employee_reply",
            input: { passed: false },
          },
        ],
        usage: {
          input_tokens: 20,
          cache_read_input_tokens: 5,
          output_tokens: 4,
        },
      },
    });
    const model = new AnthropicEmployeeAiModel({
      apiKey: "anthropic-test-key",
      baseUrl,
      providerModelId: "provider-sonnet",
      price: flatPrice(1000, 1000),
    });
    const reply = await model.complete({
      modelName: "claude-sonnet-5.6",
      purpose: "review",
      prompt: "review it",
      workingDirectory: null,
      outputSchema: REPLY_SCHEMA,
    });
    expect(recorded[0]?.body).toMatchObject({
      tools: [{ name: "employee_reply", input_schema: REPLY_SCHEMA }],
      tool_choice: { type: "tool", name: "employee_reply" },
    });
    expect(reply).toMatchObject({
      text: '{"passed":false}',
      cachedInputTokens: 5,
    });
  });

  it("gives codex exec the reply schema file with --output-schema", async () => {
    let schemaSeen: unknown = null;
    let argsSeen: string[] = [];
    const runner: CodexRunner = async (args) => {
      argsSeen = args;
      const schemaIndex = args.indexOf("--output-schema");
      schemaSeen = JSON.parse(
        readFileSync(args[schemaIndex + 1] ?? "", "utf8"),
      );
      writeFileSync(
        args[args.indexOf("--output-last-message") + 1] ?? "",
        '{"passed":true}',
      );
      return {
        exitCode: 0,
        stdout: `${JSON.stringify({ type: "turn.completed", usage: { input_tokens: 3, cached_input_tokens: 1, output_tokens: 2 } })}\n`,
        stderr: "",
      };
    };
    const model = new CodexExecEmployeeAiModel({
      environment: "local",
      codexModelId: "gpt-6-luna",
      run: runner,
      price: null,
    });
    await model.complete({
      modelName: "gpt-6-luna",
      purpose: "review",
      prompt: "review it",
      workingDirectory: "/tmp/work",
      outputSchema: REPLY_SCHEMA,
    });
    expect(argsSeen).toContain("--output-schema");
    expect(schemaSeen).toEqual(REPLY_SCHEMA);
  });
});
