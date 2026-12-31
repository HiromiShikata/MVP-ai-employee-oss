import type { Meta, StoryObj } from "@storybook/react-vite";

import { TaskProgressView } from "./TaskProgressView";

const steps = [
  {
    id: "step-1",
    position: 1,
    round: 0,
    instruction: "不具合を再現して原因を調べる",
    state: "done" as const,
  },
  {
    id: "step-2",
    position: 2,
    round: 0,
    instruction: "並び順を直して検査を足す",
    state: "current" as const,
  },
  {
    id: "step-3",
    position: 3,
    round: 0,
    instruction: "画面で確かめて成果を届ける",
    state: "waiting" as const,
  },
];

const meta = {
  title: "TaskProgressView",
  component: TaskProgressView,
  args: {
    asOf: "",
    onAsOfChange: () => {},
    version: null,
    onVersionChange: () => {},
    progress: {
      steps,
      remainingMinutes: 120,
      result: null,
      resultVersions: [],
      resolvedRevisionRequests: [],
    },
  },
} satisfies Meta<typeof TaskProgressView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const PastMoment: Story = {
  args: {
    asOf: "2026-12-30T10:00",
    progress: {
      steps,
      remainingMinutes: null,
      result: null,
      resultVersions: [],
      resolvedRevisionRequests: [],
    },
  },
};
export const NoSteps: Story = {
  args: {
    progress: {
      steps: [],
      remainingMinutes: null,
      result: null,
      resultVersions: [],
      resolvedRevisionRequests: [],
    },
  },
};
export const RevisionResolved: Story = {
  args: {
    version: 2,
    progress: {
      steps,
      remainingMinutes: 45,
      result: {
        id: "result-2",
        version: 2,
        body: "修正した成果\n検査済み",
        createdAt: "2026-12-30T12:00:00.000Z",
        sources: [],
        reviews: [],
        revisionRequests: [],
      },
      resultVersions: [
        { id: "result-1", version: 1, createdAt: "2026-12-30T10:00:00.000Z" },
        { id: "result-2", version: 2, createdAt: "2026-12-30T12:00:00.000Z" },
      ],
      resolvedRevisionRequests: [
        {
          id: "revision-1",
          startLine: 1,
          endLine: 1,
          body: "一行目を直す",
          requesterName: "山田太郎",
          requestedVersion: 1,
        },
      ],
    },
  },
};
