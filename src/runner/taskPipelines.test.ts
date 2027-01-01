import { describe, expect, it } from "vitest";

import { taskPipelinesOfJson } from "./taskPipelines";

describe("taskPipelinesOfJson", () => {
  it.each([
    {
      name: "an engineer pipeline with a mutation check",
      text: JSON.stringify([
        {
          kind: "engineer",
          taskTypeId: "type-engineer",
          checkCommand: ["npm", "test"],
          mutation: { file: "value.txt", find: "ok", replace: "broken" },
        },
      ]),
      expected: [
        {
          kind: "engineer",
          taskTypeId: "type-engineer",
          checkCommand: ["npm", "test"],
          mutation: { file: "value.txt", find: "ok", replace: "broken" },
        },
      ],
    },
    {
      name: "a support pipeline with sources",
      text: JSON.stringify([
        {
          kind: "support",
          taskTypeId: "type-support",
          sources: [{ id: "s1", text: "answer source" }],
        },
      ]),
      expected: [
        {
          kind: "support",
          taskTypeId: "type-support",
          sources: [{ id: "s1", text: "answer source" }],
        },
      ],
    },
  ])("parses $name", ({ text, expected }) => {
    expect(taskPipelinesOfJson(text)).toEqual(expected);
  });

  it.each([
    { name: "an object instead of an array", text: "{}" },
    { name: "a pipeline without taskTypeId", text: '[{"kind":"support"}]' },
    {
      name: "an engineer pipeline with an empty check command",
      text: '[{"kind":"engineer","taskTypeId":"t","checkCommand":[]}]',
    },
    {
      name: "an unknown kind",
      text: '[{"kind":"other","taskTypeId":"t"}]',
    },
    {
      name: "a malformed mutation",
      text: '[{"kind":"engineer","taskTypeId":"t","checkCommand":["x"],"mutation":{"file":"a"}}]',
    },
  ])("rejects $name", ({ text }) => {
    expect(() => taskPipelinesOfJson(text)).toThrow();
  });
});
