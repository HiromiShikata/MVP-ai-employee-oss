import type { Mailer } from "../../domain/usecase/adapter-interface/mailer";
import type { OperatorNoticeMailer } from "../../domain/usecase/adapter-interface/operatorNoticeMailer";
import { AwsSesMailer } from "./awsSesMailer";
import { ConsoleMailer } from "./consoleMailer";
import { UnavailableMailer } from "./unavailableMailer";

export type MailerEnv = {
  ENVIRONMENT?: string;
  AWS_SES_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  MAIL_FROM?: string;
};

export function mailerOf(env: MailerEnv): Mailer & OperatorNoticeMailer {
  if (
    env.AWS_SES_REGION &&
    env.AWS_ACCESS_KEY_ID &&
    env.AWS_SECRET_ACCESS_KEY &&
    env.MAIL_FROM
  ) {
    return new AwsSesMailer(
      env.AWS_SES_REGION,
      env.AWS_ACCESS_KEY_ID,
      env.AWS_SECRET_ACCESS_KEY,
      env.MAIL_FROM,
    );
  }
  return env.ENVIRONMENT === "local"
    ? new ConsoleMailer()
    : new UnavailableMailer();
}
