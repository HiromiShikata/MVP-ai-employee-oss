import { describe, expect, it, vi } from "vitest";

import type {
  EmployeeAiModel,
  EmployeeAiRequest,
} from "./adapter-interface/employeeAiModel";
import {
  AiCostLimitedEmployeeAiModel,
  AiCostLimitReachedError,
} from "./aiCostLimitedEmployeeAiModel";

const request: EmployeeAiRequest = {
  modelName: "gpt-6-luna",
  purpose: "task",
  prompt: "complete the task",
  workingDirectory: null,
  outputSchema: null,
};
const reply = {
  text: "done",
  inputTokens: 2,
  cachedInputTokens: 0,
  outputTokens: 3,
  costYen: 7,
};

describe("AiCostLimitedEmployeeAiModel", () => {
  it("delegates an allowed call and returns its reply", async () => {
    const complete = vi.fn(async () => reply);
    const model = new AiCostLimitedEmployeeAiModel({
      inner: { complete } satisfies EmployeeAiModel,
      isCallAllowed: async () => true,
    });

    await expect(model.complete(request)).resolves.toEqual(reply);
    expect(complete).toHaveBeenCalledWith(request);
  });

  it("does not start a denied call", async () => {
    const complete = vi.fn(async () => reply);
    const model = new AiCostLimitedEmployeeAiModel({
      inner: { complete } satisfies EmployeeAiModel,
      isCallAllowed: async () => false,
    });

    await expect(model.complete(request)).rejects.toBeInstanceOf(
      AiCostLimitReachedError,
    );
    expect(complete).not.toHaveBeenCalled();
  });
});
