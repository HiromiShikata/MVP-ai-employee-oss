import type { Meta, StoryObj } from "@storybook/react-vite";
import { AuditLogPage } from ".";

const meta = {
  title: "Pages/AuditLogPage",
  component: AuditLogPage,
} satisfies Meta<typeof AuditLogPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  args: {
    initialData: {
      items: [
        {
          id: "log-1",
          tenantId: "tenant-1",
          actorUserId: "user-1",
          actorName: "佐藤花子",
          operation: "tenant.settings_update",
          objectType: "Tenant",
          objectId: "tenant-1",
          outcome: "succeeded",
          occurredAt: "2026-12-31T15:00:00.000Z",
        },
      ],
      total: 1,
      actors: [{ id: "user-1", name: "佐藤花子" }],
    },
  },
};
