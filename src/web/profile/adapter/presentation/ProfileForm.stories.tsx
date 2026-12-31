import type { Meta, StoryObj } from "@storybook/react-vite";

import { ProfileForm } from "./ProfileForm";

const meta = {
  title: "ProfileForm",
  component: ProfileForm,
} satisfies Meta<typeof ProfileForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    name: "山田花子",
    email: "yamada@example.com",
    pending: false,
    failure: null,
    message: null,
    onSubmit: () => {},
  },
};
