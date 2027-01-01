import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChatList } from "./ChatList";

const meta = {
  title: "Chat/ChatList",
  component: ChatList,
  args: {
    selectedChatId: "chat-1",
    items: [
      {
        id: "chat-1",
        title: "1 対 1",
        employeeId: "employee-1",
        employeeName: "AI社員",
        lastMessage: {
          body: "星川工房株式会社の仕事を確認しました",
          createdAt: "2026-12-30T00:00:00.000Z",
          senderKind: "employee",
        },
      },
    ],
  },
} satisfies Meta<typeof ChatList>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
