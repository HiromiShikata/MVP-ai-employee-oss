import type { Meta, StoryObj } from "@storybook/react-vite";

import { TenantBenefitControl } from "./TenantBenefitControl";
import { TenantList } from "./TenantList";

const meta = {
  title: "TenantList",
  component: TenantList,
} satisfies Meta<typeof TenantList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    tenants: [
      {
        id: "demo-tenant",
        name: "星川工房株式会社",
        status: "active",
        userCount: 2,
        createdAt: "2026-12-26T00:00:00.000Z",
      },
      {
        id: "harbor",
        name: "青空商会株式会社",
        status: "active",
        userCount: 6,
        createdAt: "2026-12-18T00:00:00.000Z",
      },
    ],
    onStatusChange: () => {},
    benefitControlOf: () => null,
  },
};

export const WithBenefit: Story = {
  args: {
    tenants: [
      {
        id: "demo-tenant",
        name: "星川工房株式会社",
        status: "active",
        userCount: 2,
        createdAt: "2026-12-26T00:00:00.000Z",
      },
      {
        id: "harbor",
        name: "青空商会株式会社",
        status: "active",
        userCount: 6,
        createdAt: "2026-12-18T00:00:00.000Z",
      },
    ],
    onStatusChange: () => {},
    benefitControlOf: (tenant) => (
      <TenantBenefitControl
        tenantName={tenant.name}
        startMonth="2026-12"
        onStartMonthChange={() => {}}
        employees={[
          { id: `${tenant.id}-employee`, name: "オープン系エンジニア 1" },
        ]}
        employeeId={`${tenant.id}-employee`}
        onEmployeeIdChange={() => {}}
        onApply={() => {}}
        appliedStartMonth="2026-12"
        appliedEndMonth="2027-02"
      />
    ),
  },
};
