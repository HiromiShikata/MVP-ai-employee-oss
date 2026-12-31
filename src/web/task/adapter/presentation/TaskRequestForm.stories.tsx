import type { Meta, StoryObj } from "@storybook/react-vite";

import { TaskRequestForm } from "./TaskRequestForm";

const meta = {
  title: "TaskRequestForm",
  component: TaskRequestForm,
  args: {
    employees: [
      {
        id: "employee-1",
        name: "AI 社員 1",
        departments: [{ id: "org-1", name: "製造" }],
      },
    ],
    pending: false,
    failure: null,
    onSubmit: () => {},
  },
} satisfies Meta<typeof TaskRequestForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Failed: Story = {
  args: {
    failure: {
      message: "仕事の題名は 1 から 200 文字で入力してください",
      rows: [],
    },
  },
};
