import type { Meta, StoryObj } from "@storybook/react-vite";

import { ResultLineText } from "./ResultLineText";

const meta = {
  title: "ResultLineText",
  component: ResultLineText,
  args: { text: "" },
} satisfies Meta<typeof ResultLineText>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {
  args: { text: "端末の台帳は、利用者ごとに 1 行にまとめます。" },
};
export const Heading: Story = { args: { text: "## 人が確かめること" } };
export const ListItem: Story = {
  args: { text: "- 読めない字: 住所の番地が不明です。" },
};
export const TableRow: Story = {
  args: { text: "| 利用者 | 端末 | 貸与日 |" },
};
export const TableRowWithMarkup: Story = {
  args: { text: "| <b>太字</b> | <script>x</script> | 2027-01-01 |" },
};
