import { afterEach, describe, expect, it, vi } from "vitest";
import { ConsoleMailer } from "./consoleMailer";

describe("ConsoleMailer.sendUserNotification", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes the recipient and the notification text to the log", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => {});
    const mailer = new ConsoleMailer();

    await mailer.sendUserNotification("user@example.test", "次の知らせです");

    expect(mailer.isAvailable()).toBe(true);
    expect(logged).toHaveBeenCalledWith(
      "[mail] to=user@example.test notification=次の知らせです",
    );
  });
});
