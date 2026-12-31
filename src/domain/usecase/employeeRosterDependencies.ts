import type { FileStorage } from "./adapter-interface/fileStorage";
import type { EmployeeRosterRepository } from "./adapter-interface/repository/employeeRosterRepository";
import type { OrganizationRepository } from "./adapter-interface/repository/organizationRepository";
import type { UserRepository } from "./adapter-interface/repository/userRepository";

export type EmployeeRosterDependencies = {
  employeeRoster: EmployeeRosterRepository;
  organizations: OrganizationRepository;
  users: Pick<UserRepository, "organizationIds" | "viewableOrganizationIds">;
  files: FileStorage;
  now: () => Date;
};
