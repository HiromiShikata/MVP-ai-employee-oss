import type { EmployeeAiJsonSchema } from "@/domain/usecase/adapter-interface/employeeAiModel";

const STRING_ARRAY_SCHEMA = { type: "array", items: { type: "string" } };

export const PLAN_REPLY_SCHEMA: EmployeeAiJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "ambiguous",
    "readings",
    "decisionNeeded",
    "estimatedMinutes",
    "steps",
  ],
  properties: {
    ambiguous: { type: "boolean" },
    readings: STRING_ARRAY_SCHEMA,
    decisionNeeded: {
      type: ["string", "null"],
      enum: ["money", "contract", "personalData", null],
    },
    estimatedMinutes: { type: "integer" },
    steps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "instruction"],
        properties: {
          kind: { type: "string", enum: ["work"] },
          instruction: { type: "string" },
        },
      },
    },
  },
};

export const REVIEW_REPLY_SCHEMA: EmployeeAiJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["passed", "findings"],
  properties: {
    passed: { type: "boolean" },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["body", "line"],
        properties: {
          body: { type: "string" },
          line: { type: ["integer", "null"] },
        },
      },
    },
  },
};

export const SUPPORT_ANSWER_REPLY_SCHEMA: EmployeeAiJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["sentences", "readings", "consultReason"],
  properties: {
    sentences: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "sourceIds"],
        properties: {
          text: { type: "string" },
          sourceIds: STRING_ARRAY_SCHEMA,
        },
      },
    },
    readings: STRING_ARRAY_SCHEMA,
    consultReason: {
      type: ["string", "null"],
      enum: ["sourceMissing", "decisionNeeded", "ambiguousRequest", null],
    },
  },
};
