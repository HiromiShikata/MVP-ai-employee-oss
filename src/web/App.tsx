import { useCallback, useEffect, useState } from "react";
import { AppDisplay } from "./AppDisplay";
import { AuditLogPage } from "./auditLog";
import { ChatDrawerPanel, ChatPage } from "./chat";
import { ConsultationListPage, ConsultationPage } from "./consultation";
import { useConsultationOpenCount } from "./consultation/adapter/repository/useConsultationOpenCount";
import { ContractPage } from "./contract";
import {
  EmployeeDetailPage,
  EmployeeHirePage,
  EmployeeInstructionPage,
  EmployeePage,
} from "./employee";
import { EmployeeAccountsPage } from "./employeeAccount";
import { AppLayout } from "./layout/adapter/presentation/AppLayout";
import { OperatorPage } from "./operator";
import {
  OrganizationImportPage,
  OrganizationListPage,
  UserImportPage,
} from "./organization";
import {
  PasswordResetConfirmPage,
  PasswordResetRequestPage,
} from "./passwordReset";
import { PrivacyPolicyPage } from "./privacy";
import { ProfilePage } from "./profile";
import { RoleFormPage, RoleListPage } from "./role";
import { SessionCreatePage } from "./session";
import { navigate } from "./shared/adapter/presentation/navigation";
import { PageHeading } from "./shared/adapter/presentation/PageHeading";
import { ApiError, apiRequest } from "./shared/adapter/repository/apiClient";
import { useLocationPath } from "./shared/adapter/repository/navigation";
import { useResource } from "./shared/adapter/repository/useResource";
import {
  actorCanManageEmployeeAccounts,
  actorCanManageSettings,
  actorCanManageUsers,
  actorCanViewTasks,
  actorHomePath,
  routeMatch,
} from "./shared/domain/route";
import type { Actor, UserNotification } from "./shared/domain/types";
import { TaskDetailPage, TaskPage } from "./task";
import { TenantSettingsPage } from "./tenantSettings";
import { UserEditPage, UserInvitePage, UserListPage } from "./user";
import { UserInvitationAcceptPage } from "./userInvitation";
import { UserNotificationListPage } from "./userNotification";

function Forbidden() {
  return <PageHeading title="ページがありません" />;
}

function AuthenticatedApp({
  actor,
  pathname,
  search,
  onActorChange,
  chatEnabled,
}: {
  actor: Actor;
  pathname: string;
  search: string;
  onActorChange: (actor: Actor | null) => void;
  chatEnabled: boolean;
}) {
  const notifications = useResource<{
    items: UserNotification[];
    unread: number;
  }>("/api/notifications");
  const consultationOpenCount = useConsultationOpenCount(
    !actor.isSuperAdmin,
    pathname,
  );
  const read = async (id: string) => {
    await apiRequest("PUT", `/api/notifications/${id}/read`);
    await notifications.reload();
  };
  const logout = async () => {
    await apiRequest("POST", "/api/auth/logout");
    onActorChange(null);
    navigate("/login");
  };
  const manageUsers = actorCanManageUsers(actor);
  const drawerChatId = new URLSearchParams(search).get("chat");
  const closeChatDrawer = () => {
    const query = new URLSearchParams(search);
    query.delete("chat");
    const rest = query.toString();
    navigate(rest === "" ? pathname : `${pathname}?${rest}`);
  };
  const page = () => {
    if (pathname === "/employees") return <EmployeePage actor={actor} />;
    if (pathname === "/employees/new") {
      return actor.isOwner ||
        actor.permissions.includes("employment_contract_management") ? (
        <EmployeeHirePage />
      ) : (
        <Forbidden />
      );
    }
    const instruction = /^\/employees\/([^/]+)\/instruction$/.exec(pathname);
    if (instruction) {
      return actor.isOwner ||
        actor.permissions.includes("employee_management") ? (
        <EmployeeInstructionPage employeeId={instruction[1] ?? ""} />
      ) : (
        <Forbidden />
      );
    }
    const employee = /^\/employees\/([^/]+)$/.exec(pathname);
    if (employee) {
      return (
        <EmployeeDetailPage
          actor={actor}
          employeeId={employee[1] ?? ""}
          chatEnabled={chatEnabled}
        />
      );
    }
    if (pathname === "/tasks") return <TaskPage actor={actor} />;
    const task = routeMatch("/tasks/*", pathname);
    if (task) {
      return (
        <TaskDetailPage
          actor={actor}
          taskId={task[0] ?? ""}
          onConsultationAnswered={consultationOpenCount.reload}
        />
      );
    }
    if (pathname === "/chats") {
      if (!chatEnabled) return <Forbidden />;
      const employeeId =
        new URLSearchParams(search).get("employee") ?? undefined;
      return actorCanViewTasks(actor) ? (
        <ChatPage actor={actor} employeeId={employeeId} />
      ) : (
        <Forbidden />
      );
    }
    const chat = routeMatch("/chats/*", pathname);
    if (chat) {
      if (!chatEnabled) return <Forbidden />;
      return actorCanViewTasks(actor) ? (
        <ChatPage chatId={chat[0] ?? ""} actor={actor} />
      ) : (
        <Forbidden />
      );
    }
    const accounts = /^\/employees\/([^/]+)\/accounts$/.exec(pathname);
    if (accounts) {
      if (!chatEnabled) return <Forbidden />;
      return actorCanManageEmployeeAccounts(actor) ? (
        <EmployeeAccountsPage employeeId={accounts[1] ?? ""} />
      ) : (
        <Forbidden />
      );
    }
    const consultation = routeMatch("/consultations/*", pathname);
    if (consultation) {
      return (
        <ConsultationPage
          consultationId={consultation[0] ?? ""}
          onAnswered={consultationOpenCount.reload}
        />
      );
    }
    if (pathname === "/consultations")
      return <ConsultationListPage onAnswered={consultationOpenCount.reload} />;
    if (pathname === "/contracts")
      return (
        <ContractPage
          canRetrieve={actor.isOwner || actor.permissions.includes("task_view")}
        />
      );
    if (pathname.startsWith("/operator/") && actor.isSuperAdmin) {
      return <OperatorPage pathname={pathname} />;
    }
    if (pathname === "/profile") {
      return <ProfilePage actor={actor} onActorChange={onActorChange} />;
    }
    if (pathname === "/notifications") {
      return (
        <UserNotificationListPage
          notifications={notifications.data?.items ?? []}
          loading={!notifications.data}
          error={notifications.error}
          onRead={read}
        />
      );
    }
    if (pathname === "/audit-logs") return <AuditLogPage />;
    if (actorCanManageSettings(actor) && pathname === "/settings") {
      return <TenantSettingsPage />;
    }
    if (manageUsers) {
      if (pathname === "/users") {
        return <UserListPage search={search} />;
      }
      if (pathname === "/users/invite") {
        return <UserInvitePage />;
      }
      if (pathname === "/users/import") {
        return <UserImportPage actor={actor} />;
      }
      const user = routeMatch("/users/*", pathname);
      if (user) {
        return <UserEditPage userId={user[0] ?? ""} />;
      }
      if (pathname === "/roles") {
        return <RoleListPage actor={actor} />;
      }
      if (actor.isOwner && pathname === "/roles/new") {
        return <RoleFormPage key="new" roleId={null} />;
      }
      const role = routeMatch("/roles/*", pathname);
      if (actor.isOwner && role) {
        return <RoleFormPage key={role[0]} roleId={role[0] ?? null} />;
      }
      if (pathname === "/organizations") {
        return <OrganizationListPage actor={actor} />;
      }
      if (pathname === "/organizations/import") {
        return <OrganizationImportPage actor={actor} />;
      }
    }
    return <Forbidden />;
  };
  return (
    <AppLayout
      actor={actor}
      pathname={pathname}
      notifications={notifications.data?.items ?? []}
      counts={{
        consultation: consultationOpenCount.count,
        notification: notifications.data?.unread ?? 0,
      }}
      onNotificationRead={read}
      onLogout={logout}
      chatEnabled={chatEnabled}
      key={pathname}
    >
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">{page()}</div>
        {chatEnabled && drawerChatId && actorCanViewTasks(actor) ? (
          <ChatDrawerPanel
            chatId={drawerChatId}
            actor={actor}
            onClose={closeChatDrawer}
          />
        ) : null}
      </div>
    </AppLayout>
  );
}

export function App() {
  const { pathname, search } = useLocationPath();
  const [actor, setActor] = useState<Actor | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [chatEnabled, setChatEnabled] = useState(false);
  const load = useCallback(async () => {
    try {
      setActor(await apiRequest<Actor>("GET", "/api/auth/session"));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        setActor(null);
      } else {
        setError(failure instanceof Error ? failure.message : String(failure));
      }
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void apiRequest<{ chat: boolean }>("GET", "/api/features")
      .then((features) => setChatEnabled(features.chat))
      .catch(() => setChatEnabled(false));
  }, []);
  const signIn = (signedIn: Actor) => {
    setActor(signedIn);
    navigate(actorHomePath(signedIn));
  };
  const redirect =
    actor === null
      ? "/login"
      : actor && (pathname === "/" || pathname === "/login")
        ? actorHomePath(actor)
        : null;
  const invitation = routeMatch("/invitations/*", pathname);
  const reset = routeMatch("/password-reset/*", pathname);
  const isPublic =
    Boolean(invitation) ||
    Boolean(reset) ||
    pathname === "/password-reset" ||
    pathname === "/privacy";
  useEffect(() => {
    if (!isPublic && redirect && redirect !== pathname) {
      navigate(redirect);
    }
  }, [isPublic, redirect, pathname]);
  if (invitation) {
    return (
      <UserInvitationAcceptPage token={invitation[0] ?? ""} onSignIn={signIn} />
    );
  }
  if (reset) {
    return <PasswordResetConfirmPage token={reset[0] ?? ""} />;
  }
  if (pathname === "/password-reset") {
    return <PasswordResetRequestPage />;
  }
  if (pathname === "/privacy") {
    return <PrivacyPolicyPage />;
  }
  if (error || actor === undefined) {
    return (
      <AppDisplay loading={actor === undefined} error={error}>
        {null}
      </AppDisplay>
    );
  }
  if (actor === null) {
    return <SessionCreatePage onSignIn={signIn} />;
  }
  return (
    <AuthenticatedApp
      actor={actor}
      pathname={pathname}
      search={search}
      onActorChange={setActor}
      chatEnabled={chatEnabled}
    />
  );
}
