import type { Meta, StoryObj } from "@storybook/react-vite";

import { NotificationPreferenceForm } from "./NotificationPreferenceForm";

const meta = {
  title: "NotificationPreferenceForm",
  component: NotificationPreferenceForm,
} satisfies Meta<typeof NotificationPreferenceForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BothChannels: Story = {
  args: {
    inApp: true,
    email: true,
    pending: false,
    failure: null,
    message: null,
    onSubmit: () => {},
  },
};

export const EmailOnly: Story = {
  args: {
    inApp: false,
    email: true,
    pending: false,
    failure: null,
    message: null,
    onSubmit: () => {},
  },
};

export const InAppOnly: Story = {
  args: {
    inApp: true,
    email: false,
    pending: false,
    failure: null,
    message: null,
    onSubmit: () => {},
  },
};
