import type { Meta, StoryObj } from "@storybook/react-vite";

import { TaskContextView } from "./TaskContextView";

const meta = {
  title: "TaskContextView",
  component: TaskContextView,
  args: {
    context: {
      previous: {
        id: "task-0",
        title: "CSV の取り込みに件数を表示する",
        status: "completed",
      },
      next: {
        id: "task-2",
        title: "通知の未読の数を画面の上に表示する",
        status: "waiting",
      },
      messages: [
        {
          id: "message-1",
          authorName: "山田花子",
          body: "仕事の一覧が古い順になっています。直してください。",
          createdAt: "2026-12-30T01:00:00.000Z",
        },
      ],
    },
  },
} satisfies Meta<typeof TaskContextView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
