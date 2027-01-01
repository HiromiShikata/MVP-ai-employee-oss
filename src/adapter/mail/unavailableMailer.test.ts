import { describe, expect, it } from "vitest";
import { UnavailableMailer } from "./unavailableMailer";

describe("UnavailableMailer", () => {
  it("reports itself unavailable and fails every user notification", async () => {
    const mailer = new UnavailableMailer();

    expect(mailer.isAvailable()).toBe(false);
    await expect(
      mailer.sendUserNotification("user@example.test", "次の知らせです"),
    ).rejects.toThrow("mail delivery is not configured");
  });
});
