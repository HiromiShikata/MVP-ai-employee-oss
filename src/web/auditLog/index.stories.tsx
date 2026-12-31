import type { Meta, StoryObj } from "@storybook/react-vite";
import { AuditLogPage } from ".";

const meta = {
  title: "Pages/AuditLogPage",
  component: AuditLogPage,
} satisfies Meta<typeof AuditLogPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
