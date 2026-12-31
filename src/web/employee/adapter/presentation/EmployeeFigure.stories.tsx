import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeDeskFigure, EmployeePortrait } from "./EmployeeFigure";

const meta = {
  title: "EmployeePortrait",
  component: EmployeePortrait,
} satisfies Meta<typeof EmployeePortrait>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Engineer: Story = {
  args: { name: "オープン系エンジニア 1", figure: "engineer", photoUrl: null },
};
export const Support: Story = {
  args: { name: "カスタマーサポート 1", figure: "support", photoUrl: null },
};
export const Desk: Story = {
  args: Engineer.args,
  render: () => <EmployeeDeskFigure figure="engineer" />,
};
