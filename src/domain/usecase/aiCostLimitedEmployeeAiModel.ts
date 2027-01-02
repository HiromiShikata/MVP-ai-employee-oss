import type {
  EmployeeAiModel,
  EmployeeAiReply,
  EmployeeAiRequest,
} from "./adapter-interface/employeeAiModel";

export class AiCostLimitReachedError extends Error {
  public constructor() {
    super("AI の費用上限に達しました");
    this.name = "AiCostLimitReachedError";
  }
}

export class AiCostLimitedEmployeeAiModel implements EmployeeAiModel {
  private readonly inner: EmployeeAiModel;
  private readonly isCallAllowed: () => Promise<boolean>;

  public constructor(input: {
    inner: EmployeeAiModel;
    isCallAllowed: () => Promise<boolean>;
  }) {
    this.inner = input.inner;
    this.isCallAllowed = input.isCallAllowed;
  }

  public async complete(request: EmployeeAiRequest): Promise<EmployeeAiReply> {
    if (!(await this.isCallAllowed())) throw new AiCostLimitReachedError();
    return this.inner.complete(request);
  }
}
