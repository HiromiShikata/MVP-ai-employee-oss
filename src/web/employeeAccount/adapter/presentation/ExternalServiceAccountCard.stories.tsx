import type { Meta, StoryObj } from "@storybook/react-vite";

import { ExternalServiceAccountCard } from "./ExternalServiceAccountCard";

const connectedItem = {
  account: {
    id: "acc-1",
    externalServiceId: "slack",
    displayName: "AI社員A",
    status: "connected" as const,
    disconnectReason: null,
  },
  targets: [
    {
      externalChannelId: "C1",
      externalChannelName: "general",
      organizationId: "org-1",
    },
  ],
};

const meta = {
  title: "EmployeeAccount/ExternalServiceAccountCard",
  component: ExternalServiceAccountCard,
  args: {
    serviceName: "Slack",
    item: null,
    onConnect: () => {},
    onChooseChannels: () => {},
    channelsOpen: false,
    pending: false,
  },
} satisfies Meta<typeof ExternalServiceAccountCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {};
export const Connected: Story = { args: { item: connectedItem } };
export const Disconnected: Story = {
  args: {
    item: {
      ...connectedItem,
      account: {
        ...connectedItem.account,
        status: "disconnected",
        disconnectReason: "token_revoked",
      },
    },
  },
};
