import { readdirSync, readFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDirectory = fileURLToPath(new URL(".", import.meta.url));
const sourceDirectory = fileURLToPath(new URL("./src", import.meta.url));

function findSharedServerFiles(): string[] {
  return readdirSync(sourceDirectory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.test\.tsx?$/.test(entry.name))
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .filter(
      (path) =>
        /\.integration\.test\.tsx?$/.test(path) ||
        readFileSync(path, "utf8").includes('"@/test/harness"'),
    )
    .map((path) => relative(rootDirectory, path).split("\\").join("/"))
    .sort();
}

const sharedServerFiles = findSharedServerFiles();
const isolatedSharedServerFiles = sharedServerFiles.filter((path) =>
  path.endsWith("/chat-external-service.integration.test.ts"),
);
const pooledSharedServerFiles = sharedServerFiles.filter(
  (path) => !isolatedSharedServerFiles.includes(path),
);

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    forceRerunTriggers: [
      "**/package.json/**",
      "**/{vitest,vite}.config.*/**",
      "**/migrations/**",
    ],
    environment: "node",
    testTimeout: 30000,
    setupFiles: ["./src/test/domMatchers.ts"],
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
          exclude: sharedServerFiles,
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: {
          name: "shared-server",
          include: pooledSharedServerFiles,
          isolate: false,
          fileParallelism: false,
          maxWorkers: 1,
          hookTimeout: 120000,
          sequence: { groupOrder: 1 },
        },
      },
      {
        extends: true,
        test: {
          name: "shared-server-isolated",
          include: isolatedSharedServerFiles,
          isolate: true,
          fileParallelism: false,
          maxWorkers: 1,
          sequence: { groupOrder: 2 },
        },
      },
    ],
  },
});
