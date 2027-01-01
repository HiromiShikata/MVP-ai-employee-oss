import type { Meta, StoryObj } from "@storybook/react-vite";
import { SlackConnectButton } from "./SlackConnectButton";

const meta = {
  title: "Chat/SlackConnectButton",
  component: SlackConnectButton,
  args: {
    onConnect: () => {},
  },
} satisfies Meta<typeof SlackConnectButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Failure: Story = {
  args: {
    failure: {
      message: "Slack への接続に失敗しました",
      rows: [],
    },
  },
};
