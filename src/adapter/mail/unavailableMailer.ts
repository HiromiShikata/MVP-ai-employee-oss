import type { Mailer } from "../../domain/usecase/adapter-interface/mailer";
import type { OperatorNoticeMailer } from "../../domain/usecase/adapter-interface/operatorNoticeMailer";

export class UnavailableMailer implements Mailer, OperatorNoticeMailer {
  isAvailable(): boolean {
    return false;
  }

  async sendUserInvitation(): Promise<void> {
    throw new Error("mail delivery is not configured");
  }

  async sendPasswordReset(): Promise<void> {
    throw new Error("mail delivery is not configured");
  }

  async sendUserNotification(): Promise<void> {
    throw new Error("mail delivery is not configured");
  }

  async sendOperatorNotice(): Promise<void> {
    throw new Error("mail delivery is not configured");
  }
}
