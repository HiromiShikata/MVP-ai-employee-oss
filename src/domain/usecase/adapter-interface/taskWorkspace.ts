export type TaskWorkspaceCommandResult = {
  exitCode: number;
  output: string;
};

export interface TaskWorkspace {
  readonly directory: string;
  run(argv: readonly string[]): Promise<TaskWorkspaceCommandResult>;
  readFile(relativePath: string): Promise<string>;
  writeFile(relativePath: string, content: string): Promise<void>;
  readBaselineSnapshot(): Promise<string | null>;
  saveBaselineSnapshot(snapshot: string): Promise<void>;
  remove(): Promise<void>;
}

export interface TaskWorkspaceFactory {
  create(taskId: string): Promise<TaskWorkspace>;
  open(taskId: string): Promise<TaskWorkspace | null>;
}
