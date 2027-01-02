import type { EmployeeAiModel } from "./adapter-interface/employeeAiModel";
import type { OperatorConsultationReplyRepository } from "./adapter-interface/repository/operatorConsultationReplyRepository";

export type OperatorConsultationReplyDependencies = {
  repository: OperatorConsultationReplyRepository;
  model: EmployeeAiModel;
  modelName: import("../entity/employeeAiModel").EmployeeAiModelName;
  now: () => Date;
  newId: () => string;
};

export async function answerPendingOperatorConsultations(
  dependencies: OperatorConsultationReplyDependencies,
): Promise<void> {
  let firstFailure: unknown = null;
  for (const consultation of await dependencies.repository.listPendingOperatorReplies()) {
    const token = dependencies.newId();
    if (
      !(await dependencies.repository.claimOperatorReply(
        consultation.id,
        token,
        dependencies.now().toISOString(),
      ))
    )
      continue;
    try {
      const result = await dependencies.model.complete({
        modelName: dependencies.modelName,
        purpose: "work",
        prompt: `運営への相談に返事してください。相談:
${consultation.latestMessage.body}`,
        workingDirectory: null,
        outputSchema: {
          type: "object",
          additionalProperties: false,
          properties: { reply: { type: "string" } },
          required: ["reply"],
        },
      });
      let body = result.text;
      try {
        const parsed = JSON.parse(result.text) as {
          reply?: unknown;
          body?: unknown;
        };
        if (typeof parsed.reply === "string") body = parsed.reply;
        else if (typeof parsed.body === "string") body = parsed.body;
      } catch {}
      const inserted = await dependencies.repository.insertEmployeeReply(
        consultation.id,
        {
          id: dependencies.newId(),
          tenantId: consultation.tenantId,
          operatorConsultationId: consultation.id,
          author: "employee",
          body,
          createdAt: dependencies.now().toISOString(),
        },
        token,
      );
      if (!inserted)
        await dependencies.repository.releaseOperatorReply(
          consultation.id,
          token,
        );
    } catch (error) {
      await dependencies.repository.releaseOperatorReply(
        consultation.id,
        token,
      );
      firstFailure ??= error;
    }
  }
  if (firstFailure !== null) throw firstFailure;
}
