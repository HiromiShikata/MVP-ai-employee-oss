import type { Meta, StoryObj } from "@storybook/react-vite";

import { TaskSearchResultList } from "./TaskSearchResultList";

const meta = {
  title: "TaskSearchResultList",
  component: TaskSearchResultList,
  args: {
    offset: 0,
    pageSize: 20,
    onOffsetChange: () => {},
    total: 2,
    hits: [
      {
        taskId: "task-1",
        title: "一覧の並び順が逆になる不具合を直す",
        employeeName: "AI社員 1",
        status: "working",
        matchedIn: "title",
        snippet: "一覧の並び順が逆になる不具合を直す",
        createdAt: "2026-12-30T01:00:00.000Z",
      },
      {
        taskId: "task-5",
        title: "パスワードの再設定の問い合わせに返信する",
        employeeName: "AI社員 2",
        status: "delivered",
        matchedIn: "result",
        snippet:
          "パスワードの再設定は、ログイン画面の「パスワードの再設定」から",
        createdAt: "2026-12-29T01:00:00.000Z",
      },
    ],
  },
} satisfies Meta<typeof TaskSearchResultList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Paged: Story = { args: { total: 45 } };
export const Empty: Story = { args: { total: 0, hits: [] } };
