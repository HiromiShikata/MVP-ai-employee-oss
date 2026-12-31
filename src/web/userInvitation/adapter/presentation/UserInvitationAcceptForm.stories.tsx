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
      email: "sato.misaki@example.com",
      name: "佐藤美咲",
      tenantName: "海野制作株式会社",
    },
    pending: false,
    failure: null,
    onSubmit: () => {},
  },
};
