export type TenantStatus = "active" | "suspended";

export type Tenant = {
  id: string;
  name: string;
  status: TenantStatus;
  createdAt: string;
};

export type TenantSummary = {
  id: string;
  name: string;
  status: TenantStatus;
  userCount: number;
  createdAt: string;
};
