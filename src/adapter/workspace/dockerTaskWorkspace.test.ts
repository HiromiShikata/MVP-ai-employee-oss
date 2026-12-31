import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  type DockerExec,
  DockerTaskWorkspaceFactory,
} from "./dockerTaskWorkspace";

let hostRoot: string;

beforeEach(() => {
  hostRoot = mkdtempSync(join(tmpdir(), "docker-workspace-test-"));
});

afterEach(() => {
  rmSync(hostRoot, { recursive: true, force: true });
});

function recordingExec(): { calls: string[][]; exec: DockerExec } {
  const calls: string[][] = [];
  const exec: DockerExec = async (argv) => {
    calls.push([...argv]);
    return { exitCode: 0, output: "" };
  };
  return { calls, exec };
}

describe("DockerTaskWorkspaceFactory", () => {
  it("starts a container without network, without environment variables, with only the task directory mounted", async () => {
    const { calls, exec } = recordingExec();
    const factory = new DockerTaskWorkspaceFactory({
      image: "node:26",
      hostRoot,
      exec,
      memory: "4g",
      cpus: "2",
    });
    const workspace = await factory.create("Task 01/ab");
    const runCall = calls[0] ?? [];
    expect(runCall.slice(0, 2)).toEqual(["run", "-d"]);
    expect(runCall).toContain("--rm");
    expect(runCall[runCall.indexOf("--network") + 1]).toBe("none");
    expect(runCall[runCall.indexOf("-v") + 1]).toBe(
      `${workspace.directory}:/work`,
    );
    expect(runCall).not.toContain("-e");
    expect(runCall).not.toContain("--env");
    expect(runCall.slice(-3)).toEqual(["node:26", "sleep", "infinity"]);
    const name = runCall[runCall.indexOf("--name") + 1] ?? "";
    expect(name).toMatch(/^aiemp-task-01-ab-[a-z0-9]+$/);
    expect(workspace.directory.startsWith(hostRoot)).toBe(true);
    expect(existsSync(workspace.directory)).toBe(true);
    await workspace.remove();
  });

  it("runs a command inside the container in the work directory and returns its exit code and output", async () => {
    const calls: string[][] = [];
    const exec: DockerExec = async (argv) => {
      calls.push([...argv]);
      if (argv[0] === "exec") {
        return { exitCode: 1, output: "1 failing test" };
      }
      return { exitCode: 0, output: "" };
    };
    const factory = new DockerTaskWorkspaceFactory({
      image: "node:26",
      hostRoot,
      exec,
      memory: "4g",
      cpus: "2",
    });
    const workspace = await factory.create("task-2");
    const result = await workspace.run(["npm", "test"]);
    expect(result).toEqual({ exitCode: 1, output: "1 failing test" });
    const execCall = calls.find((argv) => argv[0] === "exec") ?? [];
    expect(execCall.slice(0, 4)).toEqual(["exec", "-w", "/work", execCall[3]]);
    expect(execCall.slice(-2)).toEqual(["npm", "test"]);
    await workspace.remove();
  });

  it("removes the container and the host directory when the workspace is removed", async () => {
    const { calls, exec } = recordingExec();
    const factory = new DockerTaskWorkspaceFactory({
      image: "node:26",
      hostRoot,
      exec,
      memory: "4g",
      cpus: "2",
    });
    const workspace = await factory.create("task-3");
    const directory = workspace.directory;
    await workspace.remove();
    const removeCall = calls.find((argv) => argv[0] === "rm") ?? [];
    expect(removeCall.slice(0, 2)).toEqual(["rm", "-f"]);
    expect(existsSync(directory)).toBe(false);
  });

  it("throws with the docker output when the container does not start", async () => {
    const exec: DockerExec = async () => ({
      exitCode: 125,
      output: "no such image",
    });
    const factory = new DockerTaskWorkspaceFactory({
      image: "missing:image",
      hostRoot,
      exec,
      memory: "4g",
      cpus: "2",
    });
    await expect(factory.create("task-4")).rejects.toThrow(/no such image/);
  });
});

function scriptedExec(inspectResult: { exitCode: number; output: string }): {
  calls: string[][];
  exec: DockerExec;
} {
  const calls: string[][] = [];
  const exec: DockerExec = async (argv) => {
    calls.push([...argv]);
    if (argv[0] === "container") {
      return inspectResult;
    }
    return { exitCode: 0, output: "" };
  };
  return { calls, exec };
}

function factoryWith(exec: DockerExec): DockerTaskWorkspaceFactory {
  return new DockerTaskWorkspaceFactory({
    image: "node:26",
    hostRoot,
    exec,
    memory: "4g",
    cpus: "2",
  });
}

function containerNameFromRun(argv: readonly string[]): string {
  return argv[argv.indexOf("--name") + 1] ?? "";
}

async function provisioned(
  taskId: string,
): Promise<{ name: string; directory: string }> {
  const { calls, exec } = recordingExec();
  const workspace = await factoryWith(exec).create(taskId);
  return {
    name: containerNameFromRun(calls[0] ?? []),
    directory: workspace.directory,
  };
}

function runArgvOf(name: string, directory: string): string[] {
  return [
    "run",
    "-d",
    "--rm",
    "--name",
    name,
    "--network",
    "none",
    "--memory",
    "4g",
    "--cpus",
    "2",
    "-v",
    `${directory}:/work`,
    "-w",
    "/work",
    "node:26",
    "sleep",
    "infinity",
  ];
}

describe("DockerTaskWorkspaceFactory.open", () => {
  const openCases = [
    {
      label: "reuses the running container when the directory exists",
      directoryExists: true,
      inspectOutput: "true\n",
      expectedCalls: (name: string): string[][] => [
        ["container", "inspect", "-f", "{{.State.Running}}", name],
      ],
    },
    {
      label:
        "runs the container again under the same name when it is not running",
      directoryExists: true,
      inspectOutput: "false\n",
      expectedCalls: (name: string, directory: string): string[][] => [
        ["container", "inspect", "-f", "{{.State.Running}}", name],
        runArgvOf(name, directory),
      ],
    },
    {
      label: "returns null when the directory is absent",
      directoryExists: false,
      inspectOutput: "true\n",
      expectedCalls: (): string[][] => [],
    },
  ];

  it.each(openCases)(
    "$label",
    async ({ directoryExists, inspectOutput, expectedCalls }) => {
      const { name, directory } = await provisioned("task-5");
      if (!directoryExists) {
        rmSync(directory, { recursive: true, force: true });
      }
      const { calls, exec } = scriptedExec({
        exitCode: 0,
        output: inspectOutput,
      });
      const workspace = await factoryWith(exec).open("task-5");
      if (!directoryExists) {
        expect(workspace).toBeNull();
        expect(calls).toEqual([]);
        return;
      }
      expect(calls).toEqual(expectedCalls(name, directory));
      expect(workspace.directory).toBe(directory);
      const callsBeforeRun = calls.length;
      await workspace.run(["pwd"]);
      expect(calls.slice(callsBeforeRun)).toEqual([
        ["exec", "-w", "/work", name, "pwd"],
      ]);
      await workspace.remove();
    },
  );

  it("saves and reads the baseline outside the mounted directory and removes it with the workspace", async () => {
    const { exec } = recordingExec();
    const workspace = await factoryWith(exec).create("task-baseline");
    const baselinePath = `${workspace.directory}.baseline`;

    await workspace.saveBaselineSnapshot("baseline snapshot");

    expect(existsSync(baselinePath)).toBe(true);
    expect(await workspace.readBaselineSnapshot()).toBe("baseline snapshot");

    await workspace.remove();

    expect(existsSync(baselinePath)).toBe(false);
    expect(await workspace.readBaselineSnapshot()).toBeNull();
  });

  it.each([{ taskId: "Task 01/ab" }, { taskId: "task-2" }])(
    "gives $taskId the same container name on every factory call",
    async ({ taskId }) => {
      const first = await provisioned(taskId);
      const second = await provisioned(taskId);
      expect(second.name).toBe(first.name);
      expect(first.name).toMatch(/^aiemp-[a-z0-9-]+-[0-9a-f]{8}$/);
    },
  );

  it("gives different taskIds different container names", async () => {
    const taskIds = ["Task 01/ab", "task-2"];
    const names = await Promise.all(
      taskIds.map(async (taskId) => (await provisioned(taskId)).name),
    );
    expect(new Set(names).size).toBe(taskIds.length);
  });
});
