import type { Meta, StoryObj } from "@storybook/react-vite";

import { ChannelTargetForm } from "./ChannelTargetForm";

const meta = {
  title: "EmployeeAccount/ChannelTargetForm",
  component: ChannelTargetForm,
  args: {
    channels: [
      { id: "C1", name: "general" },
      { id: "C2", name: "sales" },
      { id: "C3", name: "dev" },
    ],
    organizations: [
      { id: "org-1", name: "営業" },
      { id: "org-2", name: "開発" },
    ],
    selected: { C1: "org-1" },
    pending: false,
    failure: null,
    onToggle: () => {},
    onOrganizationChange: () => {},
    onSave: () => {},
  },
} satisfies Meta<typeof ChannelTargetForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
