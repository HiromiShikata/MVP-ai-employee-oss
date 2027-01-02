export const CONTAINER_EXEC_PORT = 8080;
export const CONTAINER_WORK_DIRECTORY = "/work";
export const CONTAINER_COMMAND_DEFAULT_TIMEOUT_MS = 540_000;
export const CONTAINER_COMMAND_MAX_TIMEOUT_MS = 720_000;
export const CONTAINER_OUTPUT_LIMIT_CHARACTERS = 1_000_000;

export type ContainerExecRequest = {
  argv: string[];
  timeoutMs: number | null;
};

export type ContainerExecResponse = {
  exitCode: number;
  output: string;
};

export type ContainerReadRequest = { path: string };
export type ContainerReadResponse = { content: string };
export type ContainerWriteRequest = { path: string; content: string };
export type ContainerHealthResponse = { ready: true };

export function containerWorkPathOf(
  relativePath: string,
  root: string = CONTAINER_WORK_DIRECTORY,
): string {
  const segments = relativePath.split("/");
  const invalid =
    relativePath.length === 0 ||
    relativePath.startsWith("/") ||
    relativePath.includes("\\") ||
    segments.includes("..");
  if (invalid) {
    throw new Error(`作業の場所の外は指定できません: ${relativePath}`);
  }
  return `${root}/${relativePath}`;
}

export function containerTimeoutMsOf(requested: number | null): number {
  if (requested === null) {
    return CONTAINER_COMMAND_DEFAULT_TIMEOUT_MS;
  }
  return Math.min(requested, CONTAINER_COMMAND_MAX_TIMEOUT_MS);
}
