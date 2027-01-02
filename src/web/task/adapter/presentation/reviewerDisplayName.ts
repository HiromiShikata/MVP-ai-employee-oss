import { OFFICE_REVIEWER } from "../../../../occupationCatalog/officeTaskPipeline";

const REVIEWER_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  [OFFICE_REVIEWER]: "資料との照合",
};

export function reviewerDisplayNameOf(reviewer: string): string {
  return REVIEWER_DISPLAY_NAMES[reviewer] ?? reviewer;
}
