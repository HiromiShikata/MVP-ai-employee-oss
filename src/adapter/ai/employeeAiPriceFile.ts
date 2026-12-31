import { readFileSync } from "node:fs";
import type { EmployeeAiPrice } from "./employeeAiPrice";
import { employeeAiPricesFromJson } from "./employeeAiPriceParser";

export type EmployeeAiPriceFile = {
  readAt: string;
  usdToYen: number;
  models: Record<string, EmployeeAiPrice>;
};
export { employeeAiPricesFromJson } from "./employeeAiPriceParser";
export function employeeAiPricesOf(
  path: string,
): Record<string, EmployeeAiPrice> {
  return employeeAiPricesFromJson(readFileSync(path, "utf8"), path);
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
