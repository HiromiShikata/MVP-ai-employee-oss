import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  type DeployStep,
  missingRunnerBindings,
  parseJsonc,
  planDeploy,
  runDeploySteps,
} from "../../scripts/deployCloudflare";

const repositoryRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

const readRepositoryWranglerConfig = (): unknown =>
  parseJsonc(readFileSync(join(repositoryRoot, "wrangler.jsonc"), "utf8"));

describe("parseJsonc", () => {
  it("reads comments, trailing commas, and URLs inside strings", () => {
    const parsed = parseJsonc(`{
  "origin": "https://example.test/path", // a line comment
  "note": /* block
  comment */ "ok",
  "list": ["a", "b",],
  "text": "not // a comment, nor /* this */ one",
}`);
    expect(parsed).toEqual({
      origin: "https://example.test/path",
      note: "ok",
      list: ["a", "b"],
      text: "not // a comment, nor /* this */ one",
    });
  });

  it("rejects an unterminated block comment", () => {
    expect(() => parseJsonc('{ "a": 1 /* open')).toThrow();
  });
});

const runnerBindings = {
  durable_objects: {
    bindings: [
      { name: "EMPLOYEE_RUNNER", class_name: "EmployeeRunner" },
      { name: "TASK_CONTAINER", class_name: "TaskContainer" },
    ],
  },
  containers: [{ name: "task-container", class_name: "TaskContainer" }],
  exports: {
    EmployeeRunner: { type: "durable-object", storage: "sqlite" },
    TaskContainer: {
      type: "durable-object",
      storage: "sqlite",
      container: "task-container",
    },
  },
};

const provisionedConfig = {
  env: {
    staging: {
      name: "test-staging",
      d1_databases: [
        { binding: "DB", database_name: "test-db", database_id: "0000" },
      ],
      vars: { APP_ORIGIN: "https://staging.example.test" },
      ...runnerBindings,
    },
    production: {
      name: "test-production",
      d1_databases: [
        { binding: "DB", database_name: "test-db-prod", database_id: "1111" },
      ],
      vars: { APP_ORIGIN: "https://production.example.test" },
      ...runnerBindings,
    },
  },
};

const secrets = {
  CLOUDFLARE_API_TOKEN: "test-token",
  CLOUDFLARE_ACCOUNT_ID: "test-account",
};

describe("planDeploy refusals", () => {
  it("refuses an empty environment", () => {
    const plan = planDeploy({
      environmentValue: "",
      config: provisionedConfig,
      env: secrets,
    });
    expect(plan.ok).toBe(false);
  });

  it("refuses a missing environment", () => {
    const plan = planDeploy({
      environmentValue: undefined,
      config: provisionedConfig,
      env: secrets,
    });
    expect(plan.ok).toBe(false);
  });

  it.each(["dev", "Production", "prod", " staging"])(
    "refuses an unknown environment %j",
    (environmentValue) => {
      const plan = planDeploy({
        environmentValue,
        config: provisionedConfig,
        env: secrets,
      });
      expect(plan.ok).toBe(false);
    },
  );

  it("refuses when a required secret is blank, and names it", () => {
    const plan = planDeploy({
      environmentValue: "staging",
      config: provisionedConfig,
      env: { ...secrets, CLOUDFLARE_ACCOUNT_ID: "   " },
    });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.reason).toContain("CLOUDFLARE_ACCOUNT_ID");
    }
  });

  it("refuses when the environment block is missing", () => {
    const plan = planDeploy({
      environmentValue: "staging",
      config: { env: { production: provisionedConfig.env.production } },
      env: secrets,
    });
    expect(plan.ok).toBe(false);
  });

  it("refuses while a resource is still NOT_PROVISIONED, and names its path", () => {
    const config = {
      env: {
        staging: {
          name: "test-staging",
          d1_databases: [
            {
              binding: "DB",
              database_name: "test-db",
              database_id: "NOT_PROVISIONED",
            },
          ],
        },
      },
    };
    const plan = planDeploy({
      environmentValue: "staging",
      config,
      env: secrets,
    });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.reason).toContain(
        "$.env.staging.d1_databases[0].database_id",
      );
    }
  });

  it("refuses when the employee runner bindings are missing, and names them", () => {
    const plan = planDeploy({
      environmentValue: "staging",
      config: {
        env: {
          staging: {
            name: "test-staging",
            d1_databases: [
              { binding: "DB", database_name: "test-db", database_id: "0000" },
            ],
            vars: { APP_ORIGIN: "https://staging.example.test" },
          },
        },
      },
      env: secrets,
    });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.reason).toContain("durable_objects.bindings EMPLOYEE_RUNNER");
      expect(plan.reason).toContain("exports.TaskContainer");
      expect(plan.reason).toContain("containers TaskContainer");
    }
  });

  it("refuses the repository's own wrangler.jsonc for both environments", () => {
    const config = readRepositoryWranglerConfig();
    for (const environmentValue of ["staging", "production"]) {
      const plan = planDeploy({ environmentValue, config, env: secrets });
      expect(plan.ok).toBe(false);
    }
  });
});

describe("planDeploy plan", () => {
  it("plans build, then migrations, then the worker deploy, for the chosen environment", () => {
    const plan = planDeploy({
      environmentValue: "production",
      config: provisionedConfig,
      env: secrets,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) {
      return;
    }
    expect(plan.environment).toBe("production");
    expect(plan.steps.map((step) => step.name)).toEqual([
      "build",
      "migrate",
      "deploy",
    ]);
    const migrate = plan.steps[1];
    expect(migrate?.args).toEqual(
      expect.arrayContaining(["--remote", "--env", "production"]),
    );
    const deploy = plan.steps[2];
    expect(deploy?.args).toEqual(
      expect.arrayContaining(["--env", "production"]),
    );
  });

  it("keeps the repository's staging and production resources separate", () => {
    const repositoryConfig = readRepositoryWranglerConfig() as {
      env: Record<
        string,
        {
          name: string;
          d1_databases: { database_name: string }[];
          r2_buckets: { bucket_name: string }[];
        }
      >;
    };
    const staging = repositoryConfig.env.staging;
    const production = repositoryConfig.env.production;
    expect(staging).toBeDefined();
    expect(production).toBeDefined();
    if (staging === undefined || production === undefined) {
      return;
    }
    expect(staging.name).not.toBe(production.name);
    expect(staging.d1_databases[0]?.database_name).not.toBe(
      production.d1_databases[0]?.database_name,
    );
    expect(staging.r2_buckets[0]?.bucket_name).not.toBe(
      production.r2_buckets[0]?.bucket_name,
    );
  });
});

describe("runDeploySteps", () => {
  const planSteps = (): DeployStep[] => {
    const plan = planDeploy({
      environmentValue: "staging",
      config: provisionedConfig,
      env: secrets,
    });
    if (!plan.ok) {
      throw new Error(plan.reason);
    }
    return plan.steps;
  };

  it("does not deploy when a migration fails, and returns its exit code", () => {
    const called: string[] = [];
    const code = runDeploySteps(
      planSteps(),
      (step) => {
        called.push(step.name);
        return step.name === "migrate" ? 3 : 0;
      },
      () => undefined,
    );
    expect(code).toBe(3);
    expect(called).toEqual(["build", "migrate"]);
  });

  it("does not migrate when the build fails", () => {
    const called: string[] = [];
    const code = runDeploySteps(
      planSteps(),
      (step) => {
        called.push(step.name);
        return step.name === "build" ? 1 : 0;
      },
      () => undefined,
    );
    expect(code).toBe(1);
    expect(called).toEqual(["build"]);
  });

  it("runs every step in order and returns zero when all succeed", () => {
    const called: string[] = [];
    const code = runDeploySteps(
      planSteps(),
      (step) => {
        called.push(step.name);
        return 0;
      },
      () => undefined,
    );
    expect(code).toBe(0);
    expect(called).toEqual(["build", "migrate", "deploy"]);
  });
});

describe("missingRunnerBindings", () => {
  it("reports nothing when the block declares both runner classes", () => {
    expect(missingRunnerBindings(runnerBindings)).toEqual([]);
  });

  it("declares the runner bindings in both of the repository's environments", () => {
    const config = readRepositoryWranglerConfig() as {
      env: Record<string, Record<string, unknown>>;
    };
    for (const environment of ["staging", "production"]) {
      expect(missingRunnerBindings(config.env[environment] ?? {})).toEqual([]);
    }
  });
});
