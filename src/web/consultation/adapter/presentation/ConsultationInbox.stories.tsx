import type { Meta, StoryObj } from "@storybook/react-vite";

import { storyTasks } from "../../../shared/adapter/presentation/storyData";
import { ConsultationAnswerView } from "./ConsultationAnswerView";
import { ConsultationInbox } from "./ConsultationInbox";

const items = [
  {
    id: "consult-1",
    taskId: "task-3",
    taskTitle: "部署の一覧の検査を足す",
    question: "部署の一覧の検査は、どこまで確かめますか",
    employeeName: "AI社員 1",
    employeeId: "employee-1",
    employeePhotoKey: "tenants/demo-tenant/employees/employee-1/photo",
    occupationName: "オープン系エンジニア",
    answeredAt: null,
    createdAt: "2026-12-30T01:00:00.000Z",
    stoppedMinutes: 65,
    expectedFinishAt: "2026-12-30T06:00:00.000Z",
  },
  {
    id: "consult-2",
    taskId: "task-2",
    taskTitle: "CSV の取り込みに件数を表示する",
    question: "件数はどこに表示しますか",
    employeeName: "AI社員 1",
    occupationName: "オープン系エンジニア",
    answeredAt: "2026-12-30T02:00:00.000Z",
    createdAt: "2026-12-30T01:00:00.000Z",
    stoppedMinutes: 60,
    expectedFinishAt: null,
  },
];

const meta = {
  title: "ConsultationInbox",
  component: ConsultationInbox,
  args: {
    items,
    total: 2,
    offset: 0,
    pageSize: 20,
    selectedId: "consult-1",
    focusDetail: false,
    onOffsetChange: () => {},
    detail: (
      <ConsultationAnswerView
        task={storyTasks[2]}
        waiting={items[0]}
        consultation={{
          id: "consult-1",
          tenantId: "demo-tenant",
          taskId: "task-3",
          question: "部署の一覧の検査は、どこまで確かめますか",
          answer: null,
          createdAt: "2026-12-30T01:00:00.000Z",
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
} satisfies Meta<typeof ConsultationInbox>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Paged: Story = { args: { total: 45 } };
