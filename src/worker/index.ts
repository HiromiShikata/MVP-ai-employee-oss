import { AiModelEmployeeChatReplyWriter } from "../adapter/employee-chat/aiModelEmployeeChatReplyWriter";
import { UnavailableEmployeeChatReplyWriter } from "../adapter/employee-chat/unavailableEmployeeChatReplyWriter";
import { responseError, responseJson } from "../adapter/endpoint/rest/response";
import { routePatternOf, routeRequest } from "../adapter/endpoint/rest/router";
import { handleRunnerRoute } from "../adapter/endpoint/rest/routes/runnerRoutes";
import {
  operatorMailSenderOf,
  reportUnhandledError,
} from "../adapter/error-report/reportUnhandledError";
import { WebCryptoExternalServiceTokenSealer } from "../adapter/external-service/externalServiceTokenSealer";
import { SlackExternalServiceClient } from "../adapter/external-service/slack/slackClient";
import { AwsSesMailer } from "../adapter/mail/awsSesMailer";
import { ConsoleMailer } from "../adapter/mail/consoleMailer";
import { UnavailableMailer } from "../adapter/mail/unavailableMailer";
import { D1AuditLogRepository } from "../adapter/repository/d1/d1AuditLogRepository";
import { D1ChatIdentityPromptRepository } from "../adapter/repository/d1/d1ChatIdentityPromptRepository";
import { D1CustomerConsultationInboxRepository } from "../adapter/repository/d1/d1CustomerConsultationInboxRepository";
import { D1CustomerConsultationRepository } from "../adapter/repository/d1/d1CustomerConsultationRepository";
import { D1EmployeeChatMessageRepository } from "../adapter/repository/d1/d1EmployeeChatMessageRepository";
import { D1EmployeeChatRepository } from "../adapter/repository/d1/d1EmployeeChatRepository";
import { D1EmployeeExternalServiceAccountRepository } from "../adapter/repository/d1/d1EmployeeExternalServiceAccountRepository";
import { D1EmployeeNameRepository } from "../adapter/repository/d1/d1EmployeeNameRepository";
import { D1EmployeeRepository } from "../adapter/repository/d1/d1EmployeeRepository";
import { D1EmployeeRosterRepository } from "../adapter/repository/d1/d1EmployeeRosterRepository";
import { D1ExternalServiceOAuthStateRepository } from "../adapter/repository/d1/d1ExternalServiceOAuthStateRepository";
import { D1ExternalServiceReceivedEventRepository } from "../adapter/repository/d1/d1ExternalServiceReceivedEventRepository";
import { D1FileImportRepository } from "../adapter/repository/d1/d1FileImportRepository";
import { D1OperatorConsultationRepository } from "../adapter/repository/d1/d1OperatorConsultationRepository";
import { D1OperatorCostRepository } from "../adapter/repository/d1/d1OperatorCostRepository";
import { D1OperatorErrorNotificationRepository } from "../adapter/repository/d1/d1OperatorErrorNotificationRepository";
import { D1OperatorOccupationRepository } from "../adapter/repository/d1/d1OperatorOccupationRepository";
import { D1OrganizationRepository } from "../adapter/repository/d1/d1OrganizationRepository";
import { D1PasswordResetTokenRepository } from "../adapter/repository/d1/d1PasswordResetTokenRepository";
import { D1RoleRepository } from "../adapter/repository/d1/d1RoleRepository";
import { D1SessionRepository } from "../adapter/repository/d1/d1SessionRepository";
import { D1TaskContextRepository } from "../adapter/repository/d1/d1TaskContextRepository";
import { D1TaskRepository } from "../adapter/repository/d1/d1TaskRepository";
import { D1TaskResultRepository } from "../adapter/repository/d1/d1TaskResultRepository";
import { D1TaskResultReviewFindingRepository } from "../adapter/repository/d1/d1TaskResultReviewFindingRepository";
import { D1TaskResultReviewRepository } from "../adapter/repository/d1/d1TaskResultReviewRepository";
import { D1TaskResultRevisionRequestRepository } from "../adapter/repository/d1/d1TaskResultRevisionRequestRepository";
import { D1TaskResultSourceRepository } from "../adapter/repository/d1/d1TaskResultSourceRepository";
import { D1TaskRunnerRepository } from "../adapter/repository/d1/d1TaskRunnerRepository";
import { D1TaskSearchRepository } from "../adapter/repository/d1/d1TaskSearchRepository";
import { D1TaskStepRepository } from "../adapter/repository/d1/d1TaskStepRepository";
import { D1TaskStepRunRepository } from "../adapter/repository/d1/d1TaskStepRunRepository";
import { D1TenantRepository } from "../adapter/repository/d1/d1TenantRepository";
import { D1TwoFactorCredentialRepository } from "../adapter/repository/d1/d1TwoFactorCredentialRepository";
import { D1TwoFactorLoginChallengeRepository } from "../adapter/repository/d1/d1TwoFactorLoginChallengeRepository";
import { D1TwoFactorRecoveryCodeRepository } from "../adapter/repository/d1/d1TwoFactorRecoveryCodeRepository";
import { D1UserExternalServiceAccountRepository } from "../adapter/repository/d1/d1UserExternalServiceAccountRepository";
import { D1UserInvitationRepository } from "../adapter/repository/d1/d1UserInvitationRepository";
import { D1UserNotificationRepository } from "../adapter/repository/d1/d1UserNotificationRepository";
import { D1UserRepository } from "../adapter/repository/d1/d1UserRepository";
import { WebCryptoTwoFactorSecretSealer } from "../adapter/twoFactorSecretSealer";
import { parseAiCostLimitYen } from "../domain/entity/aiCostLimit";
import { DomainError } from "../domain/entity/domainError";
import type { Mailer } from "../domain/usecase/adapter-interface/mailer";
import { AiCostLimitedEmployeeAiModel } from "../domain/usecase/aiCostLimitedEmployeeAiModel";
import { aiCostLimitReachedNow } from "../domain/usecase/aiCostLimitUseCase";
import type { ChatDependencies } from "../domain/usecase/chatDependencies";
import type { Dependencies } from "../domain/usecase/dependencies";
import { employeeChatBackfill } from "../domain/usecase/employeeChatBackfillUseCase";
import { employeeChatTaskStarterOf } from "../domain/usecase/employeeChatTaskStarter";
import { employeeWorkExpiredDelete } from "../domain/usecase/employeeContractUseCase";
import { answerPendingOperatorConsultations } from "../domain/usecase/operatorConsultationReplyUseCase";
import type { TaskRunnerDependencies } from "../domain/usecase/taskRunnerUseCase";
import { employeeAiModelFromEnvironment } from "./employeeAiModelFromEnvironment";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  FILES: R2Bucket;
  ENVIRONMENT?: string;
  AWS_SES_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  MAIL_FROM?: string;
  OPERATOR_EMAIL?: string;
  TWO_FACTOR_SECRET_KEY?: string;
  RUNNER_TOKEN?: string;
  EXTERNAL_SERVICE_TOKEN_KEY?: string;
  SLACK_CLIENT_ID?: string;
  SLACK_CLIENT_SECRET?: string;
  SLACK_SIGNING_SECRET?: string;
  SLACK_AUTHORIZE_URL?: string;
  SLACK_API_BASE_URL?: string;
  EMPLOYEE_AI_PROVIDER?: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
  EMPLOYEE_AI_PRICES?: string;
  CHAT_ENABLED?: string;
  AI_COST_LIMIT_YEN?: string;
}

function mailerOf(
  env: Env,
): Mailer &
  import("../domain/usecase/adapter-interface/operatorNoticeMailer").OperatorNoticeMailer {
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

export function dependenciesOf(env: Env, origin: string): Dependencies {
  const taskRunnerRepository = new D1TaskRunnerRepository(env.DB);
  const tasks = new D1TaskRepository(env.DB);
  const taskRunner: TaskRunnerDependencies = {
    repository: taskRunnerRepository,
    tasks,
    now: () => new Date(),
    newId: () => crypto.randomUUID(),
    tenantBenefits: taskRunnerRepository,
    operatorNoticeMailer: mailerOf(env),
    operatorEmail: env.OPERATOR_EMAIL ?? null,
    aiCostLimitYen: parseAiCostLimitYen(env.AI_COST_LIMIT_YEN),
  };
  const dependencies: Omit<Dependencies, "chat"> = {
    users: new D1UserRepository(env.DB),
    sessions: new D1SessionRepository(env.DB),
    userInvitations: new D1UserInvitationRepository(env.DB),
    passwordResetTokens: new D1PasswordResetTokenRepository(env.DB),
    roles: new D1RoleRepository(env.DB),
    organizations: new D1OrganizationRepository(env.DB),
    fileImports: new D1FileImportRepository(env.DB),
    employeeRoster: new D1EmployeeRosterRepository(env.DB),
    tenants: new D1TenantRepository(env.DB),
    userNotifications: new D1UserNotificationRepository(env.DB),
    mailer: mailerOf(env),
    origin,
    now: () => new Date(),
    files: env.FILES,
    operatorEmail: env.OPERATOR_EMAIL ?? null,
    auditLogs: new D1AuditLogRepository(env.DB),
    twoFactorCredentials: new D1TwoFactorCredentialRepository(env.DB),
    twoFactorRecoveryCodes: new D1TwoFactorRecoveryCodeRepository(env.DB),
    twoFactorLoginChallenges: new D1TwoFactorLoginChallengeRepository(env.DB),
    twoFactorSecretSealer: new WebCryptoTwoFactorSecretSealer(
      env.TWO_FACTOR_SECRET_KEY,
    ),
    twoFactorIssuer: "AI社員",
    tenantBenefits: taskRunnerRepository,
    tasks,
    customerConsultations: new D1CustomerConsultationRepository(env.DB),
    employees: new D1EmployeeRepository(env.DB),
    taskSteps: new D1TaskStepRepository(env.DB),
    taskStepRuns: new D1TaskStepRunRepository(env.DB),
    taskResults: new D1TaskResultRepository(env.DB),
    taskResultSources: new D1TaskResultSourceRepository(env.DB),
    taskResultReviews: new D1TaskResultReviewRepository(env.DB),
    taskResultReviewFindings: new D1TaskResultReviewFindingRepository(env.DB),
    taskResultRevisionRequests: new D1TaskResultRevisionRequestRepository(
      env.DB,
    ),
    taskSearch: new D1TaskSearchRepository(env.DB),
    taskContext: new D1TaskContextRepository(env.DB),
    customerConsultationInbox: new D1CustomerConsultationInboxRepository(
      env.DB,
    ),
    newId: () => crypto.randomUUID(),
    operatorConsultations: new D1OperatorConsultationRepository(env.DB),
    operatorOccupations: new D1OperatorOccupationRepository(env.DB),
    operatorCosts: new D1OperatorCostRepository(env.DB),
    taskRunner,
  };
  return {
    ...dependencies,
    chat: {
      ...chatDependenciesOf(env, taskRunner),
      taskStarter: employeeChatTaskStarterOf(dependencies),
    },
  };
}

function chatDependenciesOf(
  env: Env,
  taskRunner: TaskRunnerDependencies,
): Omit<ChatDependencies, "taskStarter"> {
  const ai = employeeAiModelFromEnvironment(env);
  const model = new AiCostLimitedEmployeeAiModel({
    inner: ai.model,
    isCallAllowed: async () => !(await aiCostLimitReachedNow(taskRunner)),
  });
  return {
    chats: new D1EmployeeChatRepository(env.DB),
    chatMessages: new D1EmployeeChatMessageRepository(env.DB),
    employeeAccounts: new D1EmployeeExternalServiceAccountRepository(env.DB),
    userAccounts: new D1UserExternalServiceAccountRepository(env.DB),
    oauthStates: new D1ExternalServiceOAuthStateRepository(env.DB),
    receivedEvents: new D1ExternalServiceReceivedEventRepository(env.DB),
    identityPrompts: new D1ChatIdentityPromptRepository(env.DB),
    employeeNames: new D1EmployeeNameRepository(env.DB),
    externalServiceClients: {
      slack: new SlackExternalServiceClient({
        clientId: env.SLACK_CLIENT_ID ?? null,
        clientSecret: env.SLACK_CLIENT_SECRET ?? null,
        authorizeUrl:
          env.SLACK_AUTHORIZE_URL ?? "https://slack.com/oauth/v2/authorize",
        apiBaseUrl: env.SLACK_API_BASE_URL ?? "https://slack.com/api",
      }),
    },
    tokenSealer: new WebCryptoExternalServiceTokenSealer(
      env.EXTERNAL_SERVICE_TOKEN_KEY,
    ),
    replyWriter: env.EMPLOYEE_AI_PROVIDER
      ? new AiModelEmployeeChatReplyWriter(model, ai.modelName)
      : new UnavailableEmployeeChatReplyWriter(),
    slackSigningSecret: env.SLACK_SIGNING_SECRET ?? null,
  };
}

const RETIRED_EMPLOYEE_WORK_DELETE_CRON = "0 15 * * *";
const OPERATOR_CONSULTATION_REPLY_CRON = "* * * * *";

async function answerOperatorConsultations(env: Env): Promise<void> {
  const ai = employeeAiModelFromEnvironment(env);
  const taskRunner = dependenciesOf(env, "").taskRunner;
  if (!taskRunner) throw new Error("task runner dependencies are unavailable");
  await answerPendingOperatorConsultations({
    repository: new D1TaskRunnerRepository(env.DB),
    model: new AiCostLimitedEmployeeAiModel({
      inner: ai.model,
      isCallAllowed: async () => !(await aiCostLimitReachedNow(taskRunner)),
    }),
    modelName: ai.modelName,
    now: () => new Date(),
    newId: () => crypto.randomUUID(),
  });
}

async function backfillEmployeeChats(env: Env): Promise<void> {
  const dependencies = dependenciesOf(env, "");
  const pending =
    await dependencies.chat.employeeAccounts.listPendingBackfills();
  const accountIds = [...new Set(pending.map((item) => item.accountId))];
  for (const accountId of accountIds) {
    const item = pending.find((candidate) => candidate.accountId === accountId);
    if (!item) continue;
    const account = await dependencies.chat.employeeAccounts.findById(
      item.tenantId,
      item.accountId,
    );
    if (!account) continue;
    try {
      await employeeChatBackfill(
        dependencies,
        account,
        item.disconnectedAt,
        item.channelId,
      );
      await dependencies.chat.employeeAccounts.completeBackfill(item.id);
    } catch (error) {
      await reportUnhandledError(
        env,
        `Slack history backfill (${account.id})`,
        error,
      );
    }
  }
}

async function retiredEmployeeWorkDelete(env: Env): Promise<void> {
  try {
    await employeeWorkExpiredDelete({
      employeeRoster: new D1EmployeeRosterRepository(env.DB),
      now: () => new Date(),
    });
  } catch (error) {
    await reportUnhandledError(env, "retired employee work delete", error);
    throw error;
  }
}

async function sendOperatorErrorDigest(env: Env): Promise<void> {
  if (!env.OPERATOR_EMAIL) return;
  try {
    const repository = new D1OperatorErrorNotificationRepository(env.DB);
    const sender = operatorMailSenderOf(env);
    for (const digest of await repository.listUnreported()) {
      try {
        await sender.send(
          env.OPERATOR_EMAIL,
          `AI社員の未報告エラー集計: ${digest.place}`,
          [
            `場所: ${digest.place}`,
            `エラーの種類: ${digest.errorName}`,
            `未報告の発生回数: ${digest.occurrences}`,
            `最初の発生時刻（UTC）: ${digest.firstOccurredAt}`,
            `最後の発生時刻（UTC）: ${digest.lastOccurredAt}`,
          ].join("\n"),
        );
        await repository.markReported(digest);
      } catch (error) {
        console.error("operator error digest was not delivered", error);
      }
    }
  } catch (error) {
    console.error("operator error digest was not delivered", error);
  }
}

function chatEnabledOf(env: Env): boolean {
  return env.CHAT_ENABLED === "true";
}

function isChatRoute(pathname: string): boolean {
  return (
    pathname === "/api/chats" ||
    pathname.startsWith("/api/chats/") ||
    /^\/api\/employees\/[^/]+\/chats(?:\/|$)/.test(pathname) ||
    (pathname.startsWith("/api/employees/") &&
      (pathname.includes("/external-service-accounts") ||
        pathname.includes("/external-services/"))) ||
    pathname.startsWith("/api/user-external-services/") ||
    pathname.startsWith("/api/external-services/slack/")
  );
}

export async function handleRequest(
  request: Request,
  env: Env,
  executionContext?: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url);
  const chatEnabled = chatEnabledOf(env);
  if (!chatEnabled && isChatRoute(url.pathname)) {
    return responseError(new DomainError("not_found", "見つかりません"));
  }
  if (url.pathname.startsWith("/runner/")) {
    const tasks = new D1TaskRepository(env.DB);
    const runnerResponse = await handleRunnerRoute(request, {
      repository: new D1TaskRunnerRepository(env.DB),
      tasks,
      token: env.RUNNER_TOKEN,
      now: () => new Date(),
      newId: () => crypto.randomUUID(),
      operatorNoticeMailer: mailerOf(env),
      operatorEmail: env.OPERATOR_EMAIL ?? null,
      aiCostLimitYen: parseAiCostLimitYen(env.AI_COST_LIMIT_YEN),
    });
    if (runnerResponse) return runnerResponse;
  }
  if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  try {
    return await routeRequest({
      request,
      url,
      dependencies: dependenciesOf(env, url.origin),
      secureCookie: env.ENVIRONMENT !== "local",
      chatEnabled,
      executionContext,
      reportUnhandledError: (place, error) =>
        reportUnhandledError(env, place, error),
    });
  } catch (error) {
    if (error instanceof DomainError) return responseError(error);
    console.error(error);
    const reportId = await reportUnhandledError(
      env,
      `${request.method} ${routePatternOf(request.method, url.pathname)}`,
      error,
    );
    return responseJson(
      { error: "処理に失敗しました" },
      500,
      reportId === null ? {} : { "x-error-report-id": reportId },
    );
  }
}

export default {
  fetch(
    request: Request,
    env: Env,
    executionContext: ExecutionContext,
  ): Promise<Response> {
    return handleRequest(request, env, executionContext);
  },
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (controller.cron === OPERATOR_CONSULTATION_REPLY_CRON) {
      if (!chatEnabledOf(env)) return;
      await backfillEmployeeChats(env);
      await answerOperatorConsultations(env);
      return;
    }
    if (controller.cron === RETIRED_EMPLOYEE_WORK_DELETE_CRON) {
      await retiredEmployeeWorkDelete(env);
      return;
    }
    await sendOperatorErrorDigest(env);
  },
} satisfies ExportedHandler<Env>;
