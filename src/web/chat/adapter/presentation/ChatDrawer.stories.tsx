import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChatDrawer } from "./ChatDrawer";
import { ChatThread } from "./ChatThread";

const meta = {
  title: "Chat/ChatDrawer",
  component: ChatDrawer,
  args: {
    title: "会話",
    onClose: () => {},
    children: (
      <ChatThread
        title="資料作成の相談"
        channelLabel="#general"
        employeeName="AI社員A"
        employeeOccupationName="営業"
        pending={false}
        failure={null}
        onSend={() => {}}
        messages={Array.from({ length: 10 }, (_, index) => ({
          id: `m${index + 1}`,
          speaker: index % 3 === 0 ? "you" : "employee",
          speakerName: index % 3 === 0 ? "中村" : "AI社員A",
          body: `会話メッセージ ${index + 1}。提案資料の内容を確認しました。`,
          sourceLabel: "画面",
          speakerPhotoUrl: null,
          taskHref: null,
          createdAt: `2026-12-30 10:${String(index).padStart(2, "0")}`,
        }))}
      />
    ),
  },
} satisfies Meta<typeof ChatDrawer>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
