import { describe, expect, it } from "vitest";

import {
  type EmployeeExternalServiceActionInput,
  employeeExternalServiceActionGate,
} from "./employeeExternalServiceAccountGate";

const connectedInput: EmployeeExternalServiceActionInput = {
  accountStatus: "connected",
  targets: [{ target: "#dev", organizationId: "org-dev" }],
  employeeOrganizationIds: ["org-dev", "org-ops"],
  requestedTarget: "#dev",
};

describe("employeeExternalServiceActionGate", () => {
  it("allows an action on a registered target of an organization the employee works in", () => {
    expect(employeeExternalServiceActionGate(connectedInput)).toEqual({
      allowed: true,
    });
  });
  it("refuses each unmet condition with its own reason", () => {
    const cases: {
      name: string;
      input: EmployeeExternalServiceActionInput;
      reason: string;
    }[] = [
      {
        name: "expired account",
        input: { ...connectedInput, accountStatus: "expired" },
        reason: "accountExpired",
      },
      {
        name: "target not registered",
        input: { ...connectedInput, requestedTarget: "#other" },
        reason: "notRegisteredTarget",
      },
      {
        name: "target belongs to an organization the employee does not work in",
        input: { ...connectedInput, employeeOrganizationIds: ["org-ops"] },
        reason: "organizationNotAllowed",
      },
    ];
    expect(
      cases.map((testCase) => ({
        name: testCase.name,
        result: employeeExternalServiceActionGate(testCase.input),
      })),
    ).toEqual(
      cases.map((testCase) => ({
        name: testCase.name,
        result: { allowed: false, reason: testCase.reason },
      })),
    );
  });
});
