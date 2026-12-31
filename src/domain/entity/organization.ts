export type Organization = {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  parentOrganizationId: string | null;
};
