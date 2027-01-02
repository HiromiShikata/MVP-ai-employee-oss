import type { Mailer } from "../../domain/usecase/adapter-interface/mailer";
import type { OperatorNoticeMailer } from "../../domain/usecase/adapter-interface/operatorNoticeMailer";
import { sendAwsSesEmail } from "./awsSesEmailSender";

export class AwsSesMailer implements Mailer, OperatorNoticeMailer {
  constructor(
    private readonly region: string,
    private readonly accessKeyId: string,
    private readonly secretAccessKey: string,
    private readonly from: string,
  ) {}

  isAvailable(): boolean {
    return true;
  }

  sendUserInvitation(to: string, url: string): Promise<void> {
    return this.send(
      to,
      "AI社員への招待",
      `次の URL からアカウントを登録してください（7 日間有効）。\n${url}`,
    );
  }

  sendPasswordReset(to: string, url: string): Promise<void> {
    return this.send(
      to,
      "パスワードの再設定",
      `次の URL からパスワードを再設定してください（1 時間有効）。\n${url}`,
    );
  }

  sendUserNotification(to: string, message: string): Promise<void> {
    return this.send(to, "AI社員からのお知らせ", message);
  }

  sendOperatorNotice(to: string, subject: string, text: string): Promise<void> {
    return this.send(to, subject, text);
  }

  private send(to: string, subject: string, text: string): Promise<void> {
    return sendAwsSesEmail(
      {
        region: this.region,
        accessKeyId: this.accessKeyId,
        secretAccessKey: this.secretAccessKey,
        from: this.from,
      },
      to,
      subject,
      text,
    );
  }
}
