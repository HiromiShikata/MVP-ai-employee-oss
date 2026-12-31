import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorConsultationList } from "./OperatorConsultationList";
import { storyConsultations, storyNow } from "./storyConsultation";

const meta = {
  title: "OperatorConsultationList",
  component: OperatorConsultationList,
} satisfies Meta<typeof OperatorConsultationList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    consultations: storyConsultations,
    selectedId: "stock-sync",
    now: storyNow,
  },
};
