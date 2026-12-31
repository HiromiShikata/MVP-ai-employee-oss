import type { Meta, StoryObj } from "@storybook/react-vite";

import { UserInvitationAcceptForm } from "./UserInvitationAcceptForm";

const meta = {
  title: "UserInvitationAcceptForm",
  component: UserInvitationAcceptForm,
} satisfies Meta<typeof UserInvitationAcceptForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    invitation: {
      email: "aya.ito@example.test",
      name: "伊藤彩",
      tenantName: "星川工房株式会社",
    },
    pending: false,
    failure: null,
    onSubmit: () => {},
  },
};
