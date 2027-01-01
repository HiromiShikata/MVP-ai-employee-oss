export type EmployeeChatReplyInput = {
  tenantId: string;
  employeeId: string;
  organizationId: string;
  messageBody: string;
  recentBodies: string[];
};

export type EmployeeChatReply =
  | { kind: "task"; title: string; body: string }
  | { kind: "question"; reply: string };

export interface EmployeeChatReplyWriter {
  respond(input: EmployeeChatReplyInput): Promise<EmployeeChatReply>;
}
