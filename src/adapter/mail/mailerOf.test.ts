import { describe, expect, it } from "vitest";
import { AwsSesMailer } from "./awsSesMailer";
import { ConsoleMailer } from "./consoleMailer";
import { mailerOf } from "./mailerOf";
import { UnavailableMailer } from "./unavailableMailer";

const sesEnv = {
  AWS_SES_REGION: "ap-northeast-1",
  AWS_ACCESS_KEY_ID: "test-access-key",
  AWS_SECRET_ACCESS_KEY: "test-secret-key",
  MAIL_FROM: "noreply@example.test",
};

describe("mailerOf", () => {
  it("uses AWS SES when every SES setting is present", () => {
    expect(mailerOf({ ...sesEnv, ENVIRONMENT: "production" })).toBeInstanceOf(
      AwsSesMailer,
    );
  });

  it("uses AWS SES even in the local environment when every SES setting is present", () => {
    expect(mailerOf({ ...sesEnv, ENVIRONMENT: "local" })).toBeInstanceOf(
      AwsSesMailer,
    );
  });

  it.each([
    "AWS_SES_REGION",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "MAIL_FROM",
  ] as const)("does not use AWS SES when %s is missing", (missingKey) => {
    const env: Record<string, string | undefined> = {
      ...sesEnv,
      ENVIRONMENT: "production",
    };
    delete env[missingKey];
    expect(mailerOf(env)).toBeInstanceOf(UnavailableMailer);
  });

  it("uses the console mailer in the local environment without SES settings", () => {
    expect(mailerOf({ ENVIRONMENT: "local" })).toBeInstanceOf(ConsoleMailer);
  });

  it("is unavailable outside the local environment without SES settings", () => {
    expect(mailerOf({ ENVIRONMENT: "production" })).toBeInstanceOf(
      UnavailableMailer,
    );
    expect(mailerOf({})).toBeInstanceOf(UnavailableMailer);
  });
});
