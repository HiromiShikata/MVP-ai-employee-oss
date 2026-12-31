import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "@/components/ui/button";

import { ConsultationAnswerView } from "../../../consultation/adapter/presentation/ConsultationAnswerView";
import { storyTasks } from "../../../shared/adapter/presentation/storyData";
import type { TaskListItem } from "../../../shared/domain/types";
import { TaskDetailView } from "./TaskDetailView";

const meta = {
  title: "TaskDetailView",
  component: TaskDetailView,
} satisfies Meta<typeof TaskDetailView>;
export default meta;
type Story = StoryObj<typeof meta>;

const working = storyTasks[0] as TaskListItem;
const consulting = storyTasks[2] as TaskListItem;

export const Default: Story = {
  args: {
    task: working,
    actions: (
      <Button variant="ghost" className="h-11 justify-self-start">
        取り消す
      </Button>
    ),
  },
};
export const Consulting: Story = {
  args: {
    task: consulting,
    consultation: (
      <ConsultationAnswerView
        consultation={{
          id: "consult-1",
          tenantId: "demo-tenant",
          taskId: consulting.id,
          question: "部署の一覧の検査は、どこまで確かめますか",
          answer: null,
          createdAt: "2026-12-30T02:00:00.000Z",
        }}
        options={[
          {
            id: "option-a",
            tenantId: "demo-tenant",
            customerConsultationId: "consult-1",
            label: "表示の確認だけにする",
            effect: "今日中に終わります",
          },
        ]}
        pending={false}
        failure={null}
        onChoose={() => {}}
        onAnswerText={() => {}}
      />
    ),
  },
};
