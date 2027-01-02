import { describe, expect, it } from "vitest";
import type { OccupationDefinition } from "@/occupationCatalog/occupationDefinition";
import { OCCUPATION_CATALOG } from "@/occupationCatalog/roles/index";
import {
  officeTaskTypeChoicePromptOf,
  officeTaskTypeChoiceSchemaOf,
  parseOfficeTaskTypeChoice,
} from "./officeTaskTypeChoice";

const accounting = OCCUPATION_CATALOG.find(
  (occupation) => occupation.id === "accounting",
) as OccupationDefinition;
const [firstId, , thirdId] = accounting.taskTypes.map((type) => type.id);

describe("parseOfficeTaskTypeChoice", () => {
  it.each([
    [JSON.stringify({ taskTypeId: firstId }), firstId],
    [JSON.stringify({ taskTypeId: thirdId }), thirdId],
    [JSON.stringify({ taskTypeId: null }), null],
  ])("reads the choice %s", (text, expected) => {
    expect(parseOfficeTaskTypeChoice(text, accounting)).toBe(expected);
  });

  it.each([
    ["not json"],
    [JSON.stringify({})],
    [JSON.stringify({ taskTypeId: "other-role-task" })],
    [JSON.stringify({ taskTypeId: 3 })],
    ["null"],
  ])("rejects the reply %s", (text) => {
    expect(() => parseOfficeTaskTypeChoice(text, accounting)).toThrow();
  });
});

describe("officeTaskTypeChoiceSchemaOf", () => {
  it("allows only the role's task type ids or null", () => {
    expect(officeTaskTypeChoiceSchemaOf(accounting)).toEqual({
      type: "object",
      additionalProperties: false,
      required: ["taskTypeId"],
      properties: {
        taskTypeId: {
          anyOf: [
            {
              type: "string",
              enum: accounting.taskTypes.map((type) => type.id),
            },
            { type: "null" },
          ],
        },
      },
    });
  });
});

describe("officeTaskTypeChoicePromptOf", () => {
  it("lists every task type of the role with the request text", () => {
    const prompt = officeTaskTypeChoicePromptOf(accounting, {
      title: "request title",
      body: "request body",
    });
    expect(prompt).toContain("title: request title");
    expect(prompt).toContain("body: request body");
    for (const type of accounting.taskTypes) {
      expect(prompt).toContain(`id: ${type.id}, name: ${type.name}`);
    }
  });
});
