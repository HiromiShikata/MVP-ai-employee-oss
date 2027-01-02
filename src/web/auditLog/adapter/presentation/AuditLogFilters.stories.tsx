import type { Meta, StoryObj } from "@storybook/react-vite";
import { AuditLogFilters } from "./AuditLogFilters";

const meta = {
  title: "AuditLog/AuditLogFilters",
  component: AuditLogFilters,
  args: {
    values: {
      fromDate: "2027-01-01",
      toDate: "2027-01-31",
      userId: "",
      operation: "",
    },
    actors: [{ id: "user-1", name: "佐藤花子" }],
    onChange: () => {},
  },
} satisfies Meta<typeof AuditLogFilters>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
