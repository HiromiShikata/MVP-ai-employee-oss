import type { OccupationDefinition } from "../occupationDefinition.ts";
import { accountingOccupation } from "./accounting.ts";
import { customerSupportOccupation } from "./customer-support.ts";
import { dataEntryOccupation } from "./data-entry.ts";
import { ecSiteOperationOccupation } from "./ec-site-operation.ts";
import { generalAffairsOccupation } from "./general-affairs.ts";
import { informationSystemsOccupation } from "./information-systems.ts";
import { itSupportOccupation } from "./it-support.ts";
import { payrollOccupation } from "./payroll.ts";
import { salesAdministrationOccupation } from "./sales-administration.ts";
import { translationOccupation } from "./translation.ts";

export const OCCUPATION_CATALOG: readonly OccupationDefinition[] = [
  accountingOccupation,
  customerSupportOccupation,
  dataEntryOccupation,
  ecSiteOperationOccupation,
  generalAffairsOccupation,
  informationSystemsOccupation,
  itSupportOccupation,
  payrollOccupation,
  salesAdministrationOccupation,
  translationOccupation,
];
