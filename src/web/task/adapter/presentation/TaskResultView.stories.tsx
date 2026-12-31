import type { Meta, StoryObj } from "@storybook/react-vite";

import { TaskResultView } from "./TaskResultView";

const meta = {
  title: "TaskResultView",
  component: TaskResultView,
  args: {
    revisable: true,
    pending: false,
    failure: null,
    onRequestRevisions: async () => true,
    result: {
      id: "result-1",
      version: 1,
      body: "パスワードの再設定は、ログイン画面の「パスワードの再設定」から行えます。\n登録したメールアドレスに、再設定の案内が届きます。\n案内のリンクを開き、新しいパスワードを設定してください。",
      createdAt: "2026-12-30T01:00:00.000Z",
      sources: [{ id: "source-1", source: "README.md の Local development" }],
      reviews: [
        {
          id: "review-1",
          reviewer: "手順の確認",
          status: "passed",
          findings: [],
        },
        {
          id: "review-2",
          reviewer: "文面の確認",
          status: "passed",
          findings: [],
        },
      ],
      revisionRequests: [],
    },
  },
} satisfies Meta<typeof TaskResultView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithDrafts: Story = {
  args: {
    initialDrafts: [
      { startLine: 2, endLine: 2, body: "届くまでの時間を足す" },
      { startLine: 2, endLine: 3, body: "手順を番号にする" },
    ],
  },
};
export const ReadOnly: Story = { args: { revisable: false } };
export const Revising: Story = {
  args: {
    revising: true,
    result: {
      ...meta.args.result,
      revisionRequests: [
        {
          id: "revision-1",
          startLine: 2,
          endLine: 2,
          body: "届くまでの時間を足す",
          requesterName: "Owner",
          resolvedTaskResultId: null,
          resolvedVersion: null,
        },
      ],
    },
  },
};
