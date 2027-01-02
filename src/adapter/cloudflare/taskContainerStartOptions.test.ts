import { describe, expect, it } from "vitest";
import { TASK_CONTAINER_START_OPTIONS } from "./taskContainerStartOptions";

describe("TASK_CONTAINER_START_OPTIONS", () => {
  it("starts the task container without internet and without any environment variable", () => {
    expect(TASK_CONTAINER_START_OPTIONS).toEqual({
      enableInternet: false,
      instance: "basic",
    });
  });
});
