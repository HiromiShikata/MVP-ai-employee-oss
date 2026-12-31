import type {
  EmployeeAiModel,
  EmployeeAiReply,
  EmployeeAiRequest,
} from "@/domain/usecase/adapter-interface/employeeAiModel";

export type ScriptedEmployeeAiHandler = (
  request: EmployeeAiRequest,
) => Promise<string> | string;

export class ScriptedEmployeeAiModel implements EmployeeAiModel {
  public constructor(
    private readonly handler: ScriptedEmployeeAiHandler,
    private readonly costYen: number,
  ) {}

  public async complete(request: EmployeeAiRequest): Promise<EmployeeAiReply> {
    const text = await this.handler(request);
    return {
      text,
      inputTokens: 100,
      cachedInputTokens: 0,
      outputTokens: 50,
      costYen: this.costYen,
    };
  }
}
