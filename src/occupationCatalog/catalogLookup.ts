import { OCCUPATION_CATALOG } from "./roles/index.ts";

export function employeeNameOfOccupation(
  occupationId: string,
  occupationName: string,
): string {
  return (
    OCCUPATION_CATALOG.find((occupation) => occupation.id === occupationId)
      ?.employeeName ?? occupationName
  );
}
