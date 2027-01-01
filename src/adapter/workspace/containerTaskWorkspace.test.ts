import { describe, expect, it } from "vitest";

import type { TaskWorkspaceCommandResult } from "@/domain/usecase/adapter-interface/taskWorkspace";
import {
  ContainerTaskWorkspaceFactory,
  type TaskBaselineStore,
  type TaskWorkspaceSandbox,
} from "./containerTaskWorkspace";

class InMemorySandbox implements TaskWorkspaceSandbox {
  public running = false;
  public resets = 0;
  public destroys = 0;
  public readonly files = new Map<string, string>();
  public readonly commands: (readonly string[])[] = [];

  public async isRunning(): Promise<boolean> {
    return this.running;
  }

  public async reset(): Promise<void> {
    this.resets += 1;
    this.running = true;
    this.files.clear();
  }

  public async exec(
    argv: readonly string[],
  ): Promise<TaskWorkspaceCommandResult> {
    this.commands.push(argv);
    return { exitCode: 0, output: argv.join(" ") };
  }

  public async readFile(relativePath: string): Promise<string> {
    const content = this.files.get(relativePath);
    if (content === undefined) {
      throw new Error(`not found: ${relativePath}`);
    }
    return content;
  }

  public async writeFile(relativePath: string, content: string): Promise<void> {
    this.files.set(relativePath, content);
  }

  public async destroy(): Promise<void> {
    this.destroys += 1;
    this.running = false;
  }
}

class InMemoryBaselines implements TaskBaselineStore {
  public readonly values = new Map<string, string>();

  public async read(taskId: string): Promise<string | null> {
    return this.values.get(taskId) ?? null;
  }

  public async write(taskId: string, snapshot: string): Promise<void> {
    this.values.set(taskId, snapshot);
  }

  public async delete(taskId: string): Promise<void> {
    this.values.delete(taskId);
  }
}

function factoryWith(sandboxes: Map<string, InMemorySandbox>) {
  const baselines = new InMemoryBaselines();
  const factory = new ContainerTaskWorkspaceFactory({
    sandboxOf: (taskId) => {
      const existing = sandboxes.get(taskId);
      if (existing) return existing;
      const created = new InMemorySandbox();
      sandboxes.set(taskId, created);
      return created;
    },
    baselines,
  });
  return { factory, baselines };
}

describe("ContainerTaskWorkspaceFactory", () => {
  it("starts a fresh sandbox on create and reports the work directory", async () => {
    const sandboxes = new Map<string, InMemorySandbox>();
    const { factory } = factoryWith(sandboxes);

    const workspace = await factory.create("task-1");

    expect(workspace.directory).toBe("/work");
    expect(sandboxes.get("task-1")?.resets).toBe(1);
    expect(sandboxes.get("task-1")?.running).toBe(true);
  });

  it("returns null from open when the sandbox is not running", async () => {
    const sandboxes = new Map<string, InMemorySandbox>();
    const { factory } = factoryWith(sandboxes);

    expect(await factory.open("task-1")).toBeNull();
  });

  it("reopens a running sandbox without resetting its files", async () => {
    const sandboxes = new Map<string, InMemorySandbox>();
    const { factory } = factoryWith(sandboxes);
    await factory.create("task-1");
    sandboxes.get("task-1")?.files.set("kept.txt", "keep");

    const workspace = await factory.open("task-1");

    expect(workspace).not.toBeNull();
    expect(sandboxes.get("task-1")?.resets).toBe(1);
    expect(await workspace?.readFile("kept.txt")).toBe("keep");
  });

  it("passes commands, file reads and file writes to the sandbox", async () => {
    const sandboxes = new Map<string, InMemorySandbox>();
    const { factory } = factoryWith(sandboxes);
    const workspace = await factory.create("task-1");

    await workspace.writeFile("value.txt", "value = ok");
    const result = await workspace.run(["npm", "test"]);

    expect(await workspace.readFile("value.txt")).toBe("value = ok");
    expect(result).toEqual({ exitCode: 0, output: "npm test" });
    expect(sandboxes.get("task-1")?.commands).toEqual([["npm", "test"]]);
  });

  it("round-trips the baseline snapshot per task", async () => {
    const sandboxes = new Map<string, InMemorySandbox>();
    const { factory, baselines } = factoryWith(sandboxes);
    const first = await factory.create("task-1");
    const second = await factory.create("task-2");

    await first.saveBaselineSnapshot("snapshot-1");

    expect(await first.readBaselineSnapshot()).toBe("snapshot-1");
    expect(await second.readBaselineSnapshot()).toBeNull();
    expect(baselines.values.get("task-1")).toBe("snapshot-1");
  });

  it("destroys the sandbox and drops the baseline on remove, even when destroy fails", async () => {
    const sandboxes = new Map<string, InMemorySandbox>();
    const { factory, baselines } = factoryWith(sandboxes);
    const workspace = await factory.create("task-1");
    await workspace.saveBaselineSnapshot("snapshot-1");
    const sandbox = sandboxes.get("task-1");
    if (!sandbox) throw new Error("sandbox was not created");
    sandbox.destroy = async () => {
      sandbox.destroys += 1;
      throw new Error("destroy failed");
    };

    await expect(workspace.remove()).rejects.toThrow("destroy failed");

    expect(sandbox.destroys).toBe(1);
    expect(baselines.values.has("task-1")).toBe(false);
  });
});
