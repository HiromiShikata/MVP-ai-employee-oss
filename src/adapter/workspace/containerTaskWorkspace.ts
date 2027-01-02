import type {
  TaskWorkspace,
  TaskWorkspaceCommandResult,
  TaskWorkspaceFactory,
} from "@/domain/usecase/adapter-interface/taskWorkspace";
import { CONTAINER_WORK_DIRECTORY } from "./containerExecProtocol";

export interface TaskWorkspaceSandbox {
  isRunning(): Promise<boolean>;
  reset(): Promise<void>;
  exec(argv: readonly string[]): Promise<TaskWorkspaceCommandResult>;
  readFile(relativePath: string): Promise<string>;
  writeFile(relativePath: string, content: string): Promise<void>;
  destroy(): Promise<void>;
}

export interface TaskBaselineStore {
  read(taskId: string): Promise<string | null>;
  write(taskId: string, snapshot: string): Promise<void>;
  readWorkspaceSnapshot?(taskId: string): Promise<string | null>;
  writeWorkspaceSnapshot?(taskId: string, snapshot: string): Promise<void>;
  delete(taskId: string): Promise<void>;
}

export type ContainerTaskWorkspaceConfig = {
  sandboxOf: (taskId: string) => TaskWorkspaceSandbox;
  baselines: TaskBaselineStore;
};

class ContainerTaskWorkspace implements TaskWorkspace {
  public readonly directory = CONTAINER_WORK_DIRECTORY;

  public constructor(
    private readonly taskId: string,
    private readonly sandbox: TaskWorkspaceSandbox,
    private readonly baselines: TaskBaselineStore,
  ) {}

  public run(argv: readonly string[]): Promise<TaskWorkspaceCommandResult> {
    return this.sandbox.exec(argv);
  }

  public readFile(relativePath: string): Promise<string> {
    return this.sandbox.readFile(relativePath);
  }

  public writeFile(relativePath: string, content: string): Promise<void> {
    return this.sandbox.writeFile(relativePath, content);
  }

  public readBaselineSnapshot(): Promise<string | null> {
    return this.baselines.read(this.taskId);
  }

  public saveBaselineSnapshot(snapshot: string): Promise<void> {
    return this.baselines.write(this.taskId, snapshot);
  }

  public readWorkspaceSnapshot(): Promise<string | null> {
    return (
      this.baselines.readWorkspaceSnapshot?.(this.taskId) ??
      Promise.resolve(null)
    );
  }

  public saveWorkspaceSnapshot(snapshot: string): Promise<void> {
    return (
      this.baselines.writeWorkspaceSnapshot?.(this.taskId, snapshot) ??
      Promise.resolve()
    );
  }

  public async remove(): Promise<void> {
    try {
      await this.sandbox.destroy();
    } finally {
      await this.baselines.delete(this.taskId);
    }
  }
}

export class ContainerTaskWorkspaceFactory implements TaskWorkspaceFactory {
  public constructor(private readonly config: ContainerTaskWorkspaceConfig) {}

  public async create(taskId: string): Promise<TaskWorkspace> {
    const sandbox = this.config.sandboxOf(taskId);
    await sandbox.reset();
    return new ContainerTaskWorkspace(taskId, sandbox, this.config.baselines);
  }

  public async open(taskId: string): Promise<TaskWorkspace | null> {
    const sandbox = this.config.sandboxOf(taskId);
    if (!(await sandbox.isRunning())) {
      return null;
    }
    return new ContainerTaskWorkspace(taskId, sandbox, this.config.baselines);
  }
}
