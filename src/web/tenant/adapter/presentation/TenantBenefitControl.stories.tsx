import type { Meta, StoryObj } from "@storybook/react-vite";

import { TenantBenefitControl } from "./TenantBenefitControl";

const meta = {
  title: "TenantBenefitControl",
  component: TenantBenefitControl,
} satisfies Meta<typeof TenantBenefitControl>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithBenefit: Story = {
  args: {
    tenantName: "海野制作株式会社",
    startMonth: "2026-12",
    onStartMonthChange: () => {},
    onApply: () => {},
    appliedStartMonth: "2026-12",
    appliedEndMonth: "2027-02",
  },
};
