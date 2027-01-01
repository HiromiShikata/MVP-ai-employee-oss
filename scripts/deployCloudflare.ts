import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));

export const DEPLOY_ENVIRONMENTS = ["staging", "production"] as const;
export type DeployEnvironment = (typeof DEPLOY_ENVIRONMENTS)[number];

export const PLACEHOLDER_VALUE = "NOT_PROVISIONED";

export const REQUIRED_SECRET_NAMES = [
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_ACCOUNT_ID",
] as const;

export type DeployStep = {
  name: string;
  command: string;
  args: string[];
};

export type DeployPlan =
  | { ok: true; environment: DeployEnvironment; steps: DeployStep[] }
  | { ok: false; reason: string };

export type StepRunner = (step: DeployStep) => number;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function parseJsonc(text: string): unknown {
  let withoutComments = "";
  let inString = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index] ?? "";
    const next = text[index + 1] ?? "";
    if (inString) {
      withoutComments += char;
      if (char === "\\") {
        withoutComments += next;
        index++;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      withoutComments += char;
    } else if (char === "/" && next === "/") {
      while (index < text.length && text[index] !== "\n") {
        index++;
      }
    } else if (char === "/" && next === "*") {
      const end = text.indexOf("*/", index + 2);
      if (end === -1) {
        throw new Error("unterminated block comment");
      }
      index = end + 1;
    } else {
      withoutComments += char;
    }
  }

  let output = "";
  inString = false;
  for (let index = 0; index < withoutComments.length; index++) {
    const char = withoutComments[index] ?? "";
    if (inString) {
      output += char;
      if (char === "\\") {
        output += withoutComments[index + 1] ?? "";
        index++;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === ",") {
      let following = index + 1;
      while (
        following < withoutComments.length &&
        /\s/.test(withoutComments[following] ?? "")
      ) {
        following++;
      }
      const closing = withoutComments[following];
      if (closing === "}" || closing === "]") {
        continue;
      }
    }
    output += char;
  }
  return JSON.parse(output);
}

export function parseDeployEnvironment(
  value: string | undefined,
): DeployEnvironment | undefined {
  return DEPLOY_ENVIRONMENTS.find((candidate) => candidate === value);
}

export function findPlaceholderPaths(value: unknown, path: string): string[] {
  if (value === PLACEHOLDER_VALUE) {
    return [path];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      findPlaceholderPaths(item, `${path}[${index}]`),
    );
  }
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([key, item]) =>
      findPlaceholderPaths(item, `${path}.${key}`),
    );
  }
  return [];
}

export function missingRunnerBindings(
  block: Record<string, unknown>,
): string[] {
  const durableObjects = isRecord(block.durable_objects)
    ? block.durable_objects.bindings
    : undefined;
  const bindings = Array.isArray(durableObjects) ? durableObjects : [];
  const exported = isRecord(block.exports) ? block.exports : {};
  const containers = Array.isArray(block.containers) ? block.containers : [];

  const missing: string[] = [];
  for (const [name, className] of [
    ["EMPLOYEE_RUNNER", "EmployeeRunner"],
    ["TASK_CONTAINER", "TaskContainer"],
  ] as const) {
    const declared = bindings.some(
      (binding) =>
        isRecord(binding) &&
        binding.name === name &&
        binding.class_name === className,
    );
    if (!declared) {
      missing.push(`durable_objects.bindings ${name}`);
    }
    if (!isRecord(exported[className])) {
      missing.push(`exports.${className}`);
    }
  }
  const containerDeclared = containers.some(
    (container) =>
      isRecord(container) && container.class_name === "TaskContainer",
  );
  if (!containerDeclared) {
    missing.push("containers TaskContainer");
  }
  return missing;
}

export function planDeploy(input: {
  environmentValue: string | undefined;
  config: unknown;
  env: Record<string, string | undefined>;
}): DeployPlan {
  const environment = parseDeployEnvironment(input.environmentValue);
  if (environment === undefined) {
    return {
      ok: false,
      reason: `DEPLOY_ENVIRONMENT must be one of ${DEPLOY_ENVIRONMENTS.join(", ")}; got ${JSON.stringify(input.environmentValue ?? "")}`,
    };
  }

  const missingSecrets = REQUIRED_SECRET_NAMES.filter(
    (name) => (input.env[name] ?? "").trim() === "",
  );
  if (missingSecrets.length > 0) {
    return {
      ok: false,
      reason: `Missing required secret values: ${missingSecrets.join(", ")}`,
    };
  }

  const environments =
    isRecord(input.config) && isRecord(input.config.env)
      ? input.config.env
      : undefined;
  const block = environments?.[environment];
  if (!isRecord(block)) {
    return {
      ok: false,
      reason: `wrangler.jsonc has no env.${environment} block`,
    };
  }
  if (typeof block.name !== "string" || block.name.trim() === "") {
    return {
      ok: false,
      reason: `env.${environment} has no Worker name`,
    };
  }

  const placeholders = findPlaceholderPaths(block, `$.env.${environment}`);
  if (placeholders.length > 0) {
    return {
      ok: false,
      reason: `Cloudflare resources are not provisioned yet; still placeholder at: ${placeholders.join(", ")}`,
    };
  }
  const missingBindings = missingRunnerBindings(block);
  if (missingBindings.length > 0) {
    return {
      ok: false,
      reason: `env.${environment} lacks the employee runner bindings: ${missingBindings.join(", ")}`,
    };
  }

  const configArgs = ["--config", "wrangler.jsonc", "--env", environment];
  return {
    ok: true,
    environment,
    steps: [
      { name: "build", command: "npm", args: ["run", "build"] },
      {
        name: "migrate",
        command: "wrangler",
        args: [
          "d1",
          "migrations",
          "apply",
          "DB",
          "--remote",
          "--force",
          ...configArgs,
        ],
      },
      { name: "deploy", command: "wrangler", args: ["deploy", ...configArgs] },
    ],
  };
}

export function runDeploySteps(
  steps: DeployStep[],
  run: StepRunner,
  log: (line: string) => void,
): number {
  for (const step of steps) {
    log(`step ${step.name}: ${step.command} ${step.args.join(" ")}`);
    const code = run(step);
    if (code !== 0) {
      log(
        `step ${step.name} failed with exit code ${code}; the following steps were not run`,
      );
      return code;
    }
  }
  return 0;
}

export function spawnStep(step: DeployStep, env: NodeJS.ProcessEnv): number {
  const binDirectory = join(scriptDirectory, "..", "node_modules", ".bin");
  const result = spawnSync(step.command, step.args, {
    stdio: "inherit",
    env: { ...env, PATH: `${binDirectory}:${env.PATH ?? ""}` },
  });
  if (result.error !== undefined) {
    console.error(`step ${step.name} could not start: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

function main(): number {
  let config: unknown;
  try {
    config = parseJsonc(
      readFileSync(join(scriptDirectory, "..", "wrangler.jsonc"), "utf8"),
    );
  } catch {
    console.error("wrangler.jsonc could not be parsed; nothing was changed");
    return 2;
  }

  const plan = planDeploy({
    environmentValue: process.env.DEPLOY_ENVIRONMENT,
    config,
    env: process.env,
  });
  if (!plan.ok) {
    console.error(`Deploy stopped before any change: ${plan.reason}`);
    return 2;
  }

  console.log(`Deploying environment: ${plan.environment}`);
  return runDeploySteps(
    plan.steps,
    (step) => spawnStep(step, process.env),
    (line) => console.log(line),
  );
}

if (
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  process.exitCode = main();
}
