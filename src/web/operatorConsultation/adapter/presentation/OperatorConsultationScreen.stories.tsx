import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorConsultationScreen } from "./OperatorConsultationScreen";
import {
  storyConsultationDetail,
  storyConsultations,
  storyNow,
} from "./storyConsultation";

const meta = {
  title: "Operator Consultation",
  component: OperatorConsultationScreen,
  decorators: [
    (Story) => (
      <div className="grid min-w-0 content-start gap-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OperatorConsultationScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    consultations: storyConsultations,
    listError: null,
    consultation: storyConsultationDetail,
    detailError: null,
    consultationId: storyConsultationDetail.id,
    now: storyNow,
    pending: false,
    failure: null,
    onMessageCreate: () => {},
    onProceed: () => {},
    onCustomerAsk: () => {},
  },
};
