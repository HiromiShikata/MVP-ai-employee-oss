import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorCustomerQuestionForm } from "./OperatorCustomerQuestionForm";

const meta = {
  title: "OperatorCustomerQuestionForm",
  component: OperatorCustomerQuestionForm,
} satisfies Meta<typeof OperatorCustomerQuestionForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { pending: false, onSubmit: () => {} },
};
