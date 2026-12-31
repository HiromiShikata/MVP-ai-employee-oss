import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorConsultationThread } from "./OperatorConsultationThread";
import { storyConsultationDetail } from "./storyConsultation";

const meta = {
  title: "OperatorConsultationThread",
  component: OperatorConsultationThread,
} satisfies Meta<typeof OperatorConsultationThread>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    consultation: storyConsultationDetail,
    pending: false,
    failure: null,
    onMessageCreate: () => {},
    onProceed: () => {},
    onCustomerAsk: () => {},
  },
};
