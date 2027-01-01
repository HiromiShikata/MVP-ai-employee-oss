import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import type {
  TaskWorkspace,
  TaskWorkspaceCommandResult,
  TaskWorkspaceFactory,
} from "@/domain/usecase/adapter-interface/taskWorkspace";

export type DockerExec = (
  argv: readonly string[],
) => Promise<{ exitCode: number; output: string }>;

export type DockerTaskWorkspaceFactoryConfig = {
  image: string;
  hostRoot: string;
  exec: DockerExec;
  memory: string;
  cpus: string;
};

export const WORK_DIRECTORY_IN_CONTAINER = "/work";
const CONTAINER_NAME_PREFIX = "aiemp";

function containerNameOf(taskId: string): string {
  const safe = taskId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const digest = createHash("sha256").update(taskId).digest("hex").slice(0, 8);
  return `${CONTAINER_NAME_PREFIX}-${safe}-${digest}`;
}

class DockerTaskWorkspace implements TaskWorkspace {
  public constructor(
    public readonly directory: string,
    private readonly containerName: string,
    private readonly exec: DockerExec,
  ) {}

  public async run(
    argv: readonly string[],
  ): Promise<TaskWorkspaceCommandResult> {
    return this.exec([
      "exec",
      "-w",
      WORK_DIRECTORY_IN_CONTAINER,
      this.containerName,
      ...argv,
    ]);
  }

  public async readFile(relativePath: string): Promise<string> {
    return readFileSync(join(this.directory, relativePath), "utf8");
  }

  public async writeFile(relativePath: string, content: string): Promise<void> {
    writeFileSync(join(this.directory, relativePath), content);
  }

  public async readBaselineSnapshot(): Promise<string | null> {
    const baselinePath = `${this.directory}.baseline`;
    if (!existsSync(baselinePath)) {
      return null;
    }
    return readFileSync(baselinePath, "utf8");
  }

  public async saveBaselineSnapshot(snapshot: string): Promise<void> {
    writeFileSync(`${this.directory}.baseline`, snapshot);
  }

  public async remove(): Promise<void> {
    try {
      await this.exec(["rm", "-f", this.containerName]);
    } finally {
      rmSync(this.directory, { recursive: true, force: true });
      rmSync(`${this.directory}.baseline`, { force: true });
    }
  }
}

export class DockerTaskWorkspaceFactory implements TaskWorkspaceFactory {
  public constructor(
    private readonly config: DockerTaskWorkspaceFactoryConfig,
  ) {}

  public async create(taskId: string): Promise<TaskWorkspace> {
    const containerName = containerNameOf(taskId);
    const directory = join(this.config.hostRoot, containerName);
    mkdirSync(directory, { recursive: true });
    return this.start(containerName, directory);
  }

  public async open(taskId: string): Promise<TaskWorkspace | null> {
    const containerName = containerNameOf(taskId);
    const directory = join(this.config.hostRoot, containerName);
    if (!existsSync(directory)) {
      return null;
    }
    const inspected = await this.config.exec([
      "container",
      "inspect",
      "-f",
      "{{.State.Running}}",
      containerName,
    ]);
    if (inspected.exitCode === 0 && inspected.output.trim() === "true") {
      return new DockerTaskWorkspace(
        directory,
        containerName,
        this.config.exec,
      );
    }
    return this.start(containerName, directory);
  }

  private async start(
    containerName: string,
    directory: string,
  ): Promise<TaskWorkspace> {
    const started = await this.config.exec([
      "run",
      "-d",
      "--rm",
      "--name",
      containerName,
      "--network",
      "none",
      "--memory",
      this.config.memory,
      "--cpus",
      this.config.cpus,
      "-v",
      `${directory}:${WORK_DIRECTORY_IN_CONTAINER}`,
      "-w",
      WORK_DIRECTORY_IN_CONTAINER,
      this.config.image,
      "sleep",
      "infinity",
    ]);
    if (started.exitCode !== 0) {
      rmSync(directory, { recursive: true, force: true });
      throw new Error(`作業の場所を作れません: ${started.output.slice(-2000)}`);
    }
    return new DockerTaskWorkspace(directory, containerName, this.config.exec);
  }
}

export const dockerCommandExec: DockerExec = (argv) =>
  new Promise((resolve, reject) => {
    const child = spawn("docker", [...argv], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (exitCode) =>
      resolve({ exitCode: exitCode ?? 1, output }),
    );
  });
