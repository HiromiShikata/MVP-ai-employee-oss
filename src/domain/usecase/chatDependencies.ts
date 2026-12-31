import type { EmployeeChatReplyWriter } from "./adapter-interface/employeeChatReplyWriter";
import type { EmployeeChatTaskStarter } from "./adapter-interface/employeeChatTaskStarter";
import type { ExternalServiceClient } from "./adapter-interface/externalServiceClient";
import type { ExternalServiceTokenSealer } from "./adapter-interface/externalServiceTokenSealer";
import type { ChatIdentityPromptRepository } from "./adapter-interface/repository/chatIdentityPromptRepository";
import type { EmployeeChatMessageRepository } from "./adapter-interface/repository/employeeChatMessageRepository";
import type { EmployeeChatRepository } from "./adapter-interface/repository/employeeChatRepository";
import type { EmployeeExternalServiceAccountRepository } from "./adapter-interface/repository/employeeExternalServiceAccountRepository";
import type { EmployeeNameRepository } from "./adapter-interface/repository/employeeNameRepository";
import type { ExternalServiceOAuthStateRepository } from "./adapter-interface/repository/externalServiceOAuthStateRepository";
import type { ExternalServiceReceivedEventRepository } from "./adapter-interface/repository/externalServiceReceivedEventRepository";
import type { UserExternalServiceAccountRepository } from "./adapter-interface/repository/userExternalServiceAccountRepository";

export type ChatDependencies = {
  chats: EmployeeChatRepository;
  chatMessages: EmployeeChatMessageRepository;
  employeeAccounts: EmployeeExternalServiceAccountRepository;
  userAccounts: UserExternalServiceAccountRepository;
  oauthStates: ExternalServiceOAuthStateRepository;
  receivedEvents: ExternalServiceReceivedEventRepository;
  identityPrompts: ChatIdentityPromptRepository;
  employeeNames: EmployeeNameRepository;
  externalServiceClients: Record<"slack", ExternalServiceClient>;
  tokenSealer: ExternalServiceTokenSealer;
  taskStarter: EmployeeChatTaskStarter;
  replyWriter: EmployeeChatReplyWriter;
  slackSigningSecret: string | null;
};
