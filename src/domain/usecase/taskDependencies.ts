import type { CustomerConsultationRepository } from "./adapter-interface/repository/customerConsultationRepository";
import type { EmployeeRepository } from "./adapter-interface/repository/employeeRepository";
import type { EmployeeRosterRepository } from "./adapter-interface/repository/employeeRosterRepository";
import type { OrganizationRepository } from "./adapter-interface/repository/organizationRepository";
import type { TaskRepository } from "./adapter-interface/repository/taskRepository";
import type { UserRepository } from "./adapter-interface/repository/userRepository";

export type TaskDependencies = {
  tasks: TaskRepository;
  customerConsultations: CustomerConsultationRepository;
  employees: Pick<EmployeeRepository, "occupationTaskTypeIds">;
  employeeRoster: Pick<EmployeeRosterRepository, "findEntry">;
  users: Pick<UserRepository, "organizationIds" | "viewableOrganizationIds">;
  organizations: Pick<OrganizationRepository, "list">;
  now: () => Date;
  newId: () => string;
};
