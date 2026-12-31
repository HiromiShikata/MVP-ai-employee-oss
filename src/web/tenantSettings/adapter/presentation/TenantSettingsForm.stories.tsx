import type { Meta, StoryObj } from "@storybook/react-vite";

import { TenantSettingsForm } from "./TenantSettingsForm";

const meta = {
  title: "TenantSettingsForm",
  component: TenantSettingsForm,
} satisfies Meta<typeof TenantSettingsForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    settings: {
      name: "星川工房株式会社",
    },
    pending: false,
    failure: null,
    message: null,
    onSubmit: () => {},
  },
};
