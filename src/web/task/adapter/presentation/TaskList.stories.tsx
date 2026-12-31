import type { Meta, StoryObj } from "@storybook/react-vite";

import { storyTasks } from "../../../shared/adapter/presentation/storyData";
import { TaskList } from "./TaskList";

const meta = {
  title: "TaskList",
  component: TaskList,
  args: {
    canRequest: true,
    pending: false,
    onFront: () => {},
    onCancel: () => {},
    onAccept: () => {},
  },
} satisfies Meta<typeof TaskList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { tasks: storyTasks } };
export const ViewerOnly: Story = {
  args: { tasks: storyTasks, canRequest: false },
};
