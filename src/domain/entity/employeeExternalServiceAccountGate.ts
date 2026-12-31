export type EmployeeExternalServiceActionInput = {
  accountStatus: "connected" | "expired" | "suspended";
  targets: { target: string; organizationId: string }[];
  employeeOrganizationIds: string[];
  requestedTarget: string;
};

export type EmployeeExternalServiceActionResult =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | "accountExpired"
        | "notRegisteredTarget"
        | "organizationNotAllowed";
    };

export function employeeExternalServiceActionGate(
  input: EmployeeExternalServiceActionInput,
): EmployeeExternalServiceActionResult {
  if (input.accountStatus !== "connected") {
    return { allowed: false, reason: "accountExpired" };
  }
  const target = input.targets.find(
    (candidate) => candidate.target === input.requestedTarget,
  );
  if (!target) {
    return { allowed: false, reason: "notRegisteredTarget" };
  }
  if (!input.employeeOrganizationIds.includes(target.organizationId)) {
    return { allowed: false, reason: "organizationNotAllowed" };
  }
  return { allowed: true };
}
