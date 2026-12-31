import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeFigure } from "./EmployeeFigure";

const meta = {
  title: "EmployeeFigure",
  component: EmployeeFigure,
} satisfies Meta<typeof EmployeeFigure>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Engineer: Story = {
  args: { occupationName: "システムエンジニア", name: "AI 太郎" },
};
export const Support: Story = {
  args: { occupationName: "カスタマーサポート", name: "AI 花子" },
};
export const Photo: Story = {
  args: {
    occupationName: "経理",
    name: "AI 花子",
    photoUrl:
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 4'%3E%3Crect width='4' height='4' fill='%23526174'/%3E%3C/svg%3E",
  },
};
