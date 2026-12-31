import type { Meta, StoryObj } from "@storybook/react-vite";

import { storyTasks } from "../../../shared/adapter/presentation/storyData";
import { ConsultationAnswerView } from "./ConsultationAnswerView";

const options = [
  {
    id: "option-a",
    tenantId: "company",
    customerConsultationId: "consult-1",
    label: "A の見た目で直す",
    effect: "A で直す",
  },
  {
    id: "option-b",
    tenantId: "company",
    customerConsultationId: "consult-1",
    label: "B の見た目で直す",
    effect: "B で直す",
  },
];

const meta = {
  title: "ConsultationAnswerView",
  component: ConsultationAnswerView,
  args: {
    options,
    pending: false,
    failure: null,
    onChoose: () => {},
    onAnswerText: () => {},
    consultation: {
      id: "consult-1",
      tenantId: "company",
      taskId: "task-1",
      question: "どちらの見た目にしますか",
      answer: null,
      createdAt: "2026-12-30T01:00:00.000Z",
    },
  },
} satisfies Meta<typeof ConsultationAnswerView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithTask: Story = {
  args: { task: storyTasks[2] },
};
export const Answered: Story = {
  args: {
    consultation: {
      id: "consult-1",
      tenantId: "company",
      taskId: "task-1",
      question: "どちらの見た目にしますか",
      answer: {
        kind: "text",
        text: "A で進めてください",
        answeredAt: "2026-12-30T02:00:00.000Z",
      },
      createdAt: "2026-12-30T01:00:00.000Z",
    },
  },
};
export const Waiting: Story = {
  args: {
    task: storyTasks[2],
    waiting: {
      stoppedMinutes: 65,
      expectedFinishAt: "2026-12-30T06:00:00.000Z",
    },
  },
};
