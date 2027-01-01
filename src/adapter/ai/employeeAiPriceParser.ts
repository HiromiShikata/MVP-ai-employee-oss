import type { EmployeeAiPrice, EmployeeAiTierPrice } from "./employeeAiPrice";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function numberOf(
  source: string,
  model: string,
  field: string,
  value: unknown,
): number {
  if (typeof value !== "number")
    throw new Error(
      `価格ファイル ${source} のモデル ${model} の ${field} が数値ではありません`,
    );
  return value;
}
function tierPriceOf(
  source: string,
  model: string,
  tier: "short" | "long",
  value: unknown,
): EmployeeAiTierPrice {
  if (!isRecord(value))
    throw new Error(
      `価格ファイル ${source} のモデル ${model} の ${tier} がオブジェクトではありません`,
    );
  return {
    input: numberOf(source, model, `${tier}.input`, value.input),
    cachedInput: numberOf(
      source,
      model,
      `${tier}.cachedInput`,
      value.cachedInput,
    ),
    output: numberOf(source, model, `${tier}.output`, value.output),
  };
}
function modelPriceOf(
  source: string,
  model: string,
  value: unknown,
): EmployeeAiPrice {
  if (!isRecord(value))
    throw new Error(
      `価格ファイル ${source} のモデル ${model} がオブジェクトではありません`,
    );
  return {
    shortContextLimitTokens: numberOf(
      source,
      model,
      "shortContextLimitTokens",
      value.shortContextLimitTokens,
    ),
    short: tierPriceOf(source, model, "short", value.short),
    long: tierPriceOf(source, model, "long", value.long),
  };
}
export function employeeAiPricesFromJson(
  json: string,
  source = "EMPLOYEE_AI_PRICES",
): Record<string, EmployeeAiPrice> {
  const file: unknown = JSON.parse(json);
  if (!isRecord(file) || !isRecord(file.models))
    throw new Error(
      `価格ファイル ${source} の models がオブジェクトではありません`,
    );
  return Object.fromEntries(
    Object.entries(file.models).map(([model, value]) => [
      model,
      modelPriceOf(source, model, value),
    ]),
  );
}
