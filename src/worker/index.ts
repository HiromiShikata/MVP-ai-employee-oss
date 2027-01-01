import type { EmployeeRunner } from "../adapter/cloudflare/employeeRunner";
import {
  employeeRunnerWakerOf,
  runEmployeeRunnerSweep,
} from "../adapter/cloudflare/runnerRuntime";
import type { TaskContainer } from "../adapter/cloudflare/taskContainer";
import { responseError, responseJson } from "../adapter/endpoint/rest/response";
import { routePatternOf, routeRequest } from "../adapter/endpoint/rest/router";
import { handleRunnerRoute } from "../adapter/endpoint/rest/routes/runnerRoutes";
import {
  operatorMailSenderOf,
  reportUnhandledError,
} from "../adapter/error-report/reportUnhandledError";
import { mailerOf } from "../adapter/mail/mailerOf";
import { D1AuditLogRepository } from "../adapter/repository/d1/d1AuditLogRepository";
import { D1CustomerConsultationInboxRepository } from "../adapter/repository/d1/d1CustomerConsultationInboxRepository";
import { D1CustomerConsultationRepository } from "../adapter/repository/d1/d1CustomerConsultationRepository";
import { D1EmployeeRepository } from "../adapter/repository/d1/d1EmployeeRepository";
import { D1EmployeeRosterRepository } from "../adapter/repository/d1/d1EmployeeRosterRepository";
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
import { D1UserInvitationRepository } from "../adapter/repository/d1/d1UserInvitationRepository";
import { D1UserNotificationRepository } from "../adapter/repository/d1/d1UserNotificationRepository";
import { D1UserRepository } from "../adapter/repository/d1/d1UserRepository";
import { WebCryptoTwoFactorSecretSealer } from "../adapter/twoFactorSecretSealer";
import { DomainError } from "../domain/entity/domainError";
import type { Dependencies } from "../domain/usecase/dependencies";
import { employeeWorkExpiredDelete } from "../domain/usecase/employeeContractUseCase";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  FILES: R2Bucket;
  EMPLOYEE_RUNNER?: DurableObjectNamespace<EmployeeRunner>;
  TASK_CONTAINER?: DurableObjectNamespace<TaskContainer>;
  ENVIRONMENT?: string;
  AWS_SES_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  MAIL_FROM?: string;
  OPERATOR_EMAIL?: string;
  TWO_FACTOR_SECRET_KEY?: string;
  RUNNER_TOKEN?: string;
}

export function dependenciesOf(env: Env, origin: string): Dependencies {
  const taskRunnerRepository = new D1TaskRunnerRepository(env.DB);
  const tasks = new D1TaskRepository(env.DB);
  const taskRunner = {
    repository: taskRunnerRepository,
    tasks,
    now: () => new Date(),
    newId: () => crypto.randomUUID(),
    tenantBenefits: taskRunnerRepository,
    operatorNoticeMailer: mailerOf(env),
    operatorEmail: env.OPERATOR_EMAIL ?? null,
  };
  return {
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
    employeeRunnerWaker: env.EMPLOYEE_RUNNER
      ? employeeRunnerWakerOf({ ...env, EMPLOYEE_RUNNER: env.EMPLOYEE_RUNNER })
      : undefined,
  };
}

const RETIRED_EMPLOYEE_WORK_DELETE_CRON = "0 15 * * *";
// Wakes the runner of every employee that still has unfinished work, so a
// task returned to waiting by an answer is picked up within one minute.
export const EMPLOYEE_RUNNER_SWEEP_CRON = "* * * * *";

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

export async function handleRequest(
  request: Request,
  env: Env,
): Promise<Response> {
  const url = new URL(request.url);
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
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (controller.cron === EMPLOYEE_RUNNER_SWEEP_CRON) {
      if (env.EMPLOYEE_RUNNER !== undefined) {
        await runEmployeeRunnerSweep({
          ...env,
          EMPLOYEE_RUNNER: env.EMPLOYEE_RUNNER,
        });
      }
      return;
    }
    if (controller.cron === RETIRED_EMPLOYEE_WORK_DELETE_CRON) {
      await retiredEmployeeWorkDelete(env);
      return;
    }
    await sendOperatorErrorDigest(env);
  },
} satisfies ExportedHandler<Env>;
