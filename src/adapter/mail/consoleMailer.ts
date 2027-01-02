import type { Mailer } from "../../domain/usecase/adapter-interface/mailer";
import type { OperatorNoticeMailer } from "../../domain/usecase/adapter-interface/operatorNoticeMailer";

export class ConsoleMailer implements Mailer, OperatorNoticeMailer {
  isAvailable(): boolean {
    return true;
  }

  async sendUserInvitation(to: string, url: string): Promise<void> {
    console.log(`[mail] to=${to} url=${url}`);
  }

  async sendPasswordReset(to: string, url: string): Promise<void> {
    console.log(`[mail] to=${to} url=${url}`);
  }

  async sendUserNotification(to: string, message: string): Promise<void> {
    console.log(`[mail] to=${to} notification=${message}`);
  }

  async sendOperatorNotice(
    to: string,
    subject: string,
    text: string,
  ): Promise<void> {
    console.log(`[mail] to=${to} subject=${subject} text=${text}`);
  }
}
