import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import {
  CONTAINER_EXEC_PORT,
  CONTAINER_OUTPUT_LIMIT_CHARACTERS,
  CONTAINER_WORK_DIRECTORY,
  type ContainerExecRequest,
  type ContainerExecResponse,
  containerTimeoutMsOf,
  containerWorkPathOf,
} from "./containerExecProtocol.ts";

export type ContainerServerResult = { status: number; payload: unknown };

class ContainerRequestError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringFieldOf(value: unknown, field: string): string {
  if (!isRecord(value) || typeof value[field] !== "string") {
    throw new ContainerRequestError(`${field} は文字列で指定してください`);
  }
  return value[field];
}

function workPathOf(relativePath: string, root: string): string {
  try {
    return containerWorkPathOf(relativePath, root);
  } catch (error) {
    throw new ContainerRequestError(
      error instanceof Error ? error.message : String(error),
    );
  }
}

export function parseContainerExecRequest(
  value: unknown,
): ContainerExecRequest {
  if (!isRecord(value) || !Array.isArray(value.argv)) {
    throw new ContainerRequestError("argv が配列ではありません");
  }
  const argv: unknown[] = value.argv;
  if (
    argv.length === 0 ||
    !argv.every((item) => typeof item === "string" && item.length > 0)
  ) {
    throw new ContainerRequestError("argv は空でない文字列の配列です");
  }
  const timeoutMs =
    typeof value.timeoutMs === "number" && value.timeoutMs > 0
      ? value.timeoutMs
      : null;
  return { argv: argv as string[], timeoutMs };
}

function tailOf(text: string): string {
  return text.length > CONTAINER_OUTPUT_LIMIT_CHARACTERS
    ? text.slice(-CONTAINER_OUTPUT_LIMIT_CHARACTERS)
    : text;
}

export function runContainerCommand(
  argv: readonly string[],
  workingDirectory: string,
  timeoutMs: number,
): Promise<ContainerExecResponse> {
  return new Promise((resolve) => {
    const command = argv[0];
    if (command === undefined) {
      resolve({ exitCode: 2, output: "argv is empty" });
      return;
    }
    const child = spawn(command, argv.slice(1), {
      cwd: workingDirectory,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
        HOME: workingDirectory,
      },
    });
    let output = "";
    let timedOut = false;
    const append = (chunk: Buffer) => {
      output = tailOf(output + chunk.toString("utf8"));
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ exitCode: 127, output: error.message });
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      const code = timedOut ? 124 : (exitCode ?? 1);
      resolve({
        exitCode: code,
        output: timedOut ? `${output}\ncommand timed out` : output,
      });
    });
  });
}

export async function handleContainerRequest(
  method: string | undefined,
  pathname: string,
  body: string,
  workRoot: string = CONTAINER_WORK_DIRECTORY,
): Promise<ContainerServerResult> {
  try {
    if (method === "GET" && pathname === "/health") {
      return { status: 200, payload: { ready: true } };
    }
    if (method !== "POST") {
      return { status: 404, payload: { error: "not found" } };
    }
    const value: unknown = body === "" ? {} : parseJsonOf(body);
    if (pathname === "/exec") {
      const request = parseContainerExecRequest(value);
      const result = await runContainerCommand(
        request.argv,
        workRoot,
        containerTimeoutMsOf(request.timeoutMs),
      );
      return { status: 200, payload: result };
    }
    if (pathname === "/read") {
      const absolute = workPathOf(stringFieldOf(value, "path"), workRoot);
      const content = await readFile(absolute, "utf8");
      return { status: 200, payload: { content } };
    }
    if (pathname === "/write") {
      const absolute = workPathOf(stringFieldOf(value, "path"), workRoot);
      await mkdir(dirname(absolute), { recursive: true });
      await writeFile(absolute, stringFieldOf(value, "content"));
      return { status: 200, payload: { written: true } };
    }
    return { status: 404, payload: { error: "not found" } };
  } catch (error) {
    if (error instanceof ContainerRequestError) {
      return { status: 400, payload: { error: error.message } };
    }
    if (isRecord(error) && error.code === "ENOENT") {
      return { status: 404, payload: { error: "file not found" } };
    }
    return {
      status: 500,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

function parseJsonOf(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new ContainerRequestError("JSON が不正です");
  }
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("error", reject);
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}

async function serve(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const body = await readBody(request);
  const pathname = new URL(request.url ?? "/", "http://container").pathname;
  const result = await handleContainerRequest(request.method, pathname, body);
  response.writeHead(result.status, { "content-type": "application/json" });
  response.end(JSON.stringify(result.payload));
}

export function startContainerExecServer(port: number): void {
  const server = createServer((request, response) => {
    serve(request, response).catch((error: unknown) => {
      console.error("exec request failed", error);
      response.writeHead(500, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "internal error" }));
    });
  });
  server.listen(port, "0.0.0.0");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  startContainerExecServer(CONTAINER_EXEC_PORT);
}
