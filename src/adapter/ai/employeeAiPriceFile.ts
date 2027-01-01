import { readFileSync } from "node:fs";

import type { EmployeeAiPrice, EmployeeAiTierPrice } from "./employeeAiPrice";

export type EmployeeAiPriceFile = {
  readAt: string;
  usdToYen: number;
  models: Record<string, EmployeeAiPrice>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberOf(
  path: string,
  model: string,
  field: string,
  value: unknown,
): number {
  if (typeof value !== "number") {
    throw new Error(
      `価格ファイル ${path} のモデル ${model} の ${field} が数値ではありません`,
    );
  }
  return value;
}

function tierPriceOf(
  path: string,
  model: string,
  tier: "short" | "long",
  value: unknown,
): EmployeeAiTierPrice {
  if (!isRecord(value)) {
    throw new Error(
      `価格ファイル ${path} のモデル ${model} の ${tier} がオブジェクトではありません`,
    );
  }
  return {
    input: numberOf(path, model, `${tier}.input`, value.input),
    cachedInput: numberOf(
      path,
      model,
      `${tier}.cachedInput`,
      value.cachedInput,
    ),
    output: numberOf(path, model, `${tier}.output`, value.output),
  };
}

function modelPriceOf(
  path: string,
  model: string,
  value: unknown,
): EmployeeAiPrice {
  if (!isRecord(value)) {
    throw new Error(
      `価格ファイル ${path} のモデル ${model} がオブジェクトではありません`,
    );
  }
  return {
    shortContextLimitTokens: numberOf(
      path,
      model,
      "shortContextLimitTokens",
      value.shortContextLimitTokens,
    ),
    short: tierPriceOf(path, model, "short", value.short),
    long: tierPriceOf(path, model, "long", value.long),
  };
}

export function employeeAiPricesOfText(
  text: string,
  label: string,
): Record<string, EmployeeAiPrice> {
  const file: unknown = JSON.parse(text);
  if (!isRecord(file) || !isRecord(file.models)) {
    throw new Error(`価格 ${label} の models がオブジェクトではありません`);
  }
  return Object.fromEntries(
    Object.entries(file.models).map(([model, value]) => [
      model,
      modelPriceOf(label, model, value),
    ]),
  );
}

export function employeeAiPricesOf(
  path: string,
): Record<string, EmployeeAiPrice> {
  return employeeAiPricesOfText(readFileSync(path, "utf8"), path);
}

export function flatPricesOf(
  prices: Record<string, EmployeeAiPrice>,
): Record<string, { input: number; output: number }> {
  return Object.fromEntries(
    Object.entries(prices).map(([model, price]) => [
      model,
      { input: price.short.input, output: price.short.output },
    ]),
  );
}
