import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { sharedTestHarness, type TestHarness } from "@/test/harness";

describe("task progress and revision D1 contract", { timeout: 60000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await sharedTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
  });

  it("applies the result creation and revision request columns used by the progress contract", async () => {
    const resultColumns = await harness.env.DB.prepare(
      "PRAGMA table_info(task_results)",
    ).all<{ name: string; notnull: number; dflt_value: string | null }>();
    const revisionColumns = await harness.env.DB.prepare(
      "PRAGMA table_info(task_result_revision_requests)",
    ).all<{ name: string; notnull: number; dflt_value: string | null }>();

    expect(
      resultColumns.results.find((column) => column.name === "created_at"),
    ).toMatchObject({ name: "created_at", notnull: 1, dflt_value: "''" });
    for (const name of [
      "start_line",
      "end_line",
      "requested_by_user_id",
      "resolved_task_result_id",
    ]) {
      expect(
        revisionColumns.results.find((column) => column.name === name),
      ).toMatchObject({ name, notnull: 0, dflt_value: null });
    }
  });

  it("keeps the static consultation open-count route available while the inbox route is added", async () => {
    const response = await harness.request("/api/consultations/open-count");

    expect(response.status).not.toBe(404);
  });
});
