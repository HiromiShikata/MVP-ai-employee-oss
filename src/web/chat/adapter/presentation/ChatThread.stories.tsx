import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChatThread } from "./ChatThread";

const meta = {
  title: "Chat/ChatThread",
  component: ChatThread,
  args: {
    title: "資料作成の相談",
    channelLabel: "#general",
    employeeName: "AI社員A",
    employeeOccupationName: "営業",
    pending: false,
    failure: null,
    onSend: () => {},
    messages: [
      {
        id: "m1",
        speaker: "other",
        speakerName: "Member A",
        body: "<AI社員> 来月の提案資料を作って",
        sourceLabel: "Slack",
        speakerPhotoUrl: null,
        taskHref: null,
        createdAt: "2026-12-30 10:00",
      },
      {
        id: "m2",
        speaker: "employee",
        speakerName: "AI社員A",
        body: "受けました。仕事として始めます。",
        sourceLabel: "Slack",
        speakerPhotoUrl: null,
        taskHref: "/tasks/task-1",
        createdAt: "2026-12-30 10:00",
      },
      {
        id: "m3",
        speaker: "you",
        speakerName: "中村",
        body: "締切は金曜です",
        sourceLabel: "画面",
        speakerPhotoUrl: null,
        taskHref: null,
        createdAt: "2026-12-30 10:05",
      },
    ],
  },
} satisfies Meta<typeof ChatThread>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Failed: Story = {
  args: {
    failure: {
      message: "発言は 1 文字以上 2000 文字以内で入力してください",
      rows: [],
    },
  },
};
