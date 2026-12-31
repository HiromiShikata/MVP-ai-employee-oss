import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EmployeeAiPrice } from "./employeeAiPrice";
import { employeeAiPricesOf, flatPricesOf } from "./employeeAiPriceFile";

const GPT_LUNA = "gpt-6-luna";
const GPT_TERRA = "gpt-6.1-terra";

function priceEntry(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    shortContextLimitTokens: 128000,
    short: { input: 1, cachedInput: 0.5, output: 2 },
    long: { input: 3, cachedInput: 1.5, output: 6 },
    ...overrides,
  };
}

const validPrice: EmployeeAiPrice = {
  shortContextLimitTokens: 128000,
  short: { input: 1, cachedInput: 0.5, output: 2 },
  long: { input: 3, cachedInput: 1.5, output: 6 },
};

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "employee-ai-price-file-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function writePriceFile(content: unknown): string {
  const path = join(directory, "prices.json");
  writeFileSync(
    path,
    typeof content === "string" ? content : JSON.stringify(content),
    "utf8",
  );
  return path;
}

describe("employeeAiPricesOf", () => {
  it("returns the per-model price map from the models object and throws naming the file or the model and field", () => {
    const cases: {
      name: string;
      content: unknown;
      expected?: Record<string, EmployeeAiPrice>;
      throwsContaining?: string[];
    }[] = [
      {
        name: "valid file returns every model entry",
        content: {
          readAt: "2026-12-30T00:00:00Z",
          usdToYen: 150,
          models: { [GPT_LUNA]: priceEntry(), [GPT_TERRA]: priceEntry() },
        },
        expected: { [GPT_LUNA]: validPrice, [GPT_TERRA]: validPrice },
      },
      {
        name: "missing models key throws naming the file",
        content: { readAt: "2026-12-30T00:00:00Z", usdToYen: 150 },
        throwsContaining: ["prices.json", "models"],
      },
      {
        name: "models null throws naming the file",
        content: {
          readAt: "2026-12-30T00:00:00Z",
          usdToYen: 150,
          models: null,
        },
        throwsContaining: ["prices.json", "models"],
      },
      {
        name: "models string throws naming the file",
        content: { readAt: "2026-12-30T00:00:00Z", usdToYen: 150, models: "x" },
        throwsContaining: ["prices.json", "models"],
      },
      {
        name: "models array throws naming the file",
        content: { readAt: "2026-12-30T00:00:00Z", usdToYen: 150, models: [] },
        throwsContaining: ["prices.json", "models"],
      },
      {
        name: "model entry missing short.output throws naming the model and field",
        content: {
          readAt: "2026-12-30T00:00:00Z",
          usdToYen: 150,
          models: {
            [GPT_LUNA]: priceEntry({
              short: { input: 1, cachedInput: 0.5 },
            }),
          },
        },
        throwsContaining: [GPT_LUNA, "output"],
      },
      {
        name: "model entry missing shortContextLimitTokens throws naming the model and field",
        content: {
          readAt: "2026-12-30T00:00:00Z",
          usdToYen: 150,
          models: {
            [GPT_TERRA]: priceEntry({ shortContextLimitTokens: undefined }),
          },
        },
        throwsContaining: [GPT_TERRA, "shortContextLimitTokens"],
      },
    ];

    for (const testCase of cases) {
      const path = writePriceFile(testCase.content);
      if (testCase.throwsContaining) {
        let thrown: unknown = null;
        try {
          employeeAiPricesOf(path);
        } catch (error) {
          thrown = error;
        }
        expect(thrown, testCase.name).toBeInstanceOf(Error);
        for (const fragment of testCase.throwsContaining) {
          expect((thrown as Error).message, testCase.name).toContain(fragment);
        }
      } else {
        expect(employeeAiPricesOf(path), testCase.name).toEqual(
          testCase.expected,
        );
      }
    }
  });
});

describe("flatPricesOf", () => {
  it("returns the flat input and output price per model for the same file", () => {
    const cases: {
      name: string;
      models: Record<string, Record<string, unknown>>;
      expected: Record<string, { input: number; output: number }>;
    }[] = [
      {
        name: "single model keeps only short-tier input and output",
        models: { [GPT_LUNA]: priceEntry() },
        expected: { [GPT_LUNA]: { input: 1, output: 2 } },
      },
      {
        name: "every model is mapped by its own short-tier prices",
        models: {
          [GPT_LUNA]: priceEntry(),
          [GPT_TERRA]: priceEntry({
            short: { input: 10, cachedInput: 5, output: 20 },
            long: { input: 30, cachedInput: 15, output: 60 },
          }),
        },
        expected: {
          [GPT_LUNA]: { input: 1, output: 2 },
          [GPT_TERRA]: { input: 10, output: 20 },
        },
      },
      {
        name: "empty models object yields an empty map",
        models: {},
        expected: {},
      },
    ];

    for (const testCase of cases) {
      const path = writePriceFile({
        readAt: "2026-12-30T00:00:00Z",
        usdToYen: 150,
        models: testCase.models,
      });
      expect(flatPricesOf(employeeAiPricesOf(path)), testCase.name).toEqual(
        testCase.expected,
      );
    }
  });
});
