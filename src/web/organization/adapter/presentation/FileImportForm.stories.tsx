import type { Meta, StoryObj } from "@storybook/react-vite";

import { FileImportForm } from "./FileImportForm";

const meta = {
  title: "FileImportForm",
  component: FileImportForm,
} satisfies Meta<typeof FileImportForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Organizations: Story = {
  args: {
    title: "部署",
    columns: [
      {
        name: "code",
        description:
          "部署コード（同じファイル内で重複不可。登録済みなら部署名を更新）",
        required: "必須",
      },
      { name: "name", description: "部署名", required: "必須" },
    ],
    pending: false,
    failure: null,
    message: null,
    onSubmit: () => {},
  },
};
