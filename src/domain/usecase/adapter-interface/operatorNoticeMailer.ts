export interface OperatorNoticeMailer {
  sendOperatorNotice(to: string, subject: string, text: string): Promise<void>;
}
