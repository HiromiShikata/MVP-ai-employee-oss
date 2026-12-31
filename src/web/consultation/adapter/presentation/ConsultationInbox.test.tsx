import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ConsultationInbox } from "./ConsultationInbox";

const item = {
  id: "consult-1",
  taskId: "task-1",
  taskTitle: "部署の一覧の検査を足す",
  question: "どこまで確かめますか",
  employeeName: "AI社員 1",
  occupationName: "オープン系エンジニア",
  employeeId: "employee-a",
  answeredAt: null,
  createdAt: "2026-12-30T01:00:00.000Z",
  stoppedMinutes: 65,
  expectedFinishAt: null,
};

describe("ConsultationInbox", () => {
  it.each([
    {
      employeePhotoKey: "tenants/tenant-a/employees/employee-a/photo",
      src: "/api/employees/employee-a/photo",
    },
    { employeePhotoKey: null, src: null },
  ])(
    "shows the employee figure for photo key $employeePhotoKey",
    ({ employeePhotoKey, src }) => {
      const markup = renderToStaticMarkup(
        <ConsultationInbox
          items={[{ ...item, employeePhotoKey }]}
          total={1}
          offset={0}
          pageSize={20}
          selectedId={null}
          focusDetail={false}
          onOffsetChange={() => {}}
          detail={null}
        />,
      );

      expect(markup.match(/<img[^>]*src="([^"]*)"/)?.[1] ?? null).toBe(src);
    },
  );
});
