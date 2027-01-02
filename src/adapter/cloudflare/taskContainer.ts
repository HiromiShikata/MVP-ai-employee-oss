import { DurableObject } from "cloudflare:workers";
import type { TaskWorkspaceCommandResult } from "@/domain/usecase/adapter-interface/taskWorkspace";
import { CONTAINER_EXEC_PORT } from "../workspace/containerExecProtocol";
import type { RunnerBindings } from "./runnerRuntime";
import { TASK_CONTAINER_START_OPTIONS } from "./taskContainerStartOptions";

const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
const READY_ATTEMPTS = 60;
const READY_INTERVAL_MS = 500;

export class TaskContainer extends DurableObject<RunnerBindings> {
  public async isRunning(): Promise<boolean> {
    return this.ctx.container?.running ?? false;
  }

  public async reset(): Promise<void> {
    await this.destroy();
    await this.ensureStarted();
  }

  public async exec(argv: string[]): Promise<TaskWorkspaceCommandResult> {
    this.requireRunning();
    return this.request<TaskWorkspaceCommandResult>("POST", "/exec", {
      argv,
      timeoutMs: null,
    });
  }

  public async readFile(relativePath: string): Promise<string> {
    this.requireRunning();
    const response = await this.request<{ content: string }>("POST", "/read", {
      path: relativePath,
    });
    return response.content;
  }

  public async writeFile(relativePath: string, content: string): Promise<void> {
    this.requireRunning();
    await this.request("POST", "/write", { path: relativePath, content });
  }

  public async destroy(): Promise<void> {
    const container = this.ctx.container;
    if (container?.running) {
      await container.destroy();
    }
  }

  private requireContainer(): Container {
    const container = this.ctx.container;
    if (container === undefined) {
      throw new Error("この Durable Object にはコンテナがありません");
    }
    return container;
  }

  private requireRunning(): void {
    if (!this.requireContainer().running) {
      throw new Error("作業の場所が止まっています");
    }
  }

  private async ensureStarted(): Promise<void> {
    const container = this.requireContainer();
    if (!container.running) {
      const image = container.images.base;
      if (image === undefined) {
        throw new Error("コンテナのイメージ base がありません");
      }
      container.start({ image, ...TASK_CONTAINER_START_OPTIONS });
      await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
    }
    await this.waitUntilReady();
  }

  private async waitUntilReady(): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.request("GET", "/health");
        return;
      } catch (error) {
        if (attempt >= READY_ATTEMPTS) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, READY_INTERVAL_MS));
      }
    }
  }

  private async request<T = unknown>(
    method: "GET" | "POST",
    path: string,
    body: object = {},
  ): Promise<T> {
    const port = this.requireContainer().getTcpPort(CONTAINER_EXEC_PORT);
    const response = await port.fetch(`http://container${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: method === "POST" ? JSON.stringify(body) : undefined,
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      throw new Error(
        `作業の場所の要求 ${path} が失敗しました (${response.status}): ${JSON.stringify(payload)}`,
      );
    }
    return payload as T;
  }
}
