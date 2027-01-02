import { describe, expect, it } from "vitest";
import {
  AUDIT_OPERATION_LABELS,
  AUDIT_OPERATIONS,
} from "@/domain/entity/auditLog";

describe("AUDIT_OPERATION_LABELS", () => {
  it("has a unique Japanese label for every audit operation", () => {
    const labels = AUDIT_OPERATIONS.map((operation) => {
      const label = AUDIT_OPERATION_LABELS[operation];
      expect(label).toBeTypeOf("string");
      expect(label.length).toBeGreaterThan(0);
      expect(label).toMatch(/[ぁ-んァ-ヶ一-龯]/u);
      expect(label).not.toBe(operation);
      return label;
    });

    expect(new Set(labels).size).toBe(AUDIT_OPERATIONS.length);
  });
});
