export type {
  OperatorOccupation,
  OperatorTaskType,
} from "../../../domain/usecase/adapter-interface/repository/operatorOccupationRepository";

export type OperatorOccupationInput = {
  name: string;
  monthlySalaryYen: number;
};

export type OperatorTaskTypeInput = { name: string; checks: string[] };

export function taskTypeChecksOfLines(lines: string): string[] {
  return lines
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}
