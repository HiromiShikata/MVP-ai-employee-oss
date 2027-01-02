import { afterEach, describe, expect, it, vi } from "vitest";
import { ResendMailer } from "./resendMailer";

describe("ResendMailer.sendUserNotification", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the notification with its subject, recipient and text to Resend", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const mailer = new ResendMailer("resend-key", "noreply@example.test");

    await mailer.sendUserNotification("user@example.test", "次の知らせです");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [endpoint, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(endpoint).toBe("https://api.resend.com/emails");
    expect(init.headers).toMatchObject({ authorization: "Bearer resend-key" });
    expect(JSON.parse(String(init.body))).toEqual({
      from: "noreply@example.test",
      to: "user@example.test",
      subject: "AI社員からのお知らせ",
      text: "次の知らせです",
    });
  });

  it("fails with the status when Resend rejects the request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    const mailer = new ResendMailer("resend-key", "noreply@example.test");

    await expect(
      mailer.sendUserNotification("user@example.test", "次の知らせです"),
    ).rejects.toThrow("Resend send failed with status 500");
  });
});
