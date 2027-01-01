import {
  Bell,
  Briefcase,
  Building,
  Building2,
  ClipboardList,
  FileSignature,
  History,
  LogOut,
  Menu,
  MessageCircleQuestion,
  MessagesSquare,
  Settings,
  ShieldCheck,
  UserCog,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import type { Actor, UserNotification } from "../../../shared/domain/types";
import { navigationItems } from "../../domain/navigationItems";

const navigationIcons: Record<string, typeof Users> = {
  "/employees": Users,
  "/tasks": ClipboardList,
  "/chats": MessagesSquare,
  "/consultations": MessageCircleQuestion,
  "/contracts": FileSignature,
  "/users": UserCog,
  "/roles": ShieldCheck,
  "/organizations": Building2,
  "/settings": Settings,
  "/audit-logs": History,
  "/operator/tenants": Building,
  "/operator/occupations": Briefcase,
  "/operator/costs": Wallet,
  "/operator/consultations": MessageCircleQuestion,
};

function SidebarItems({
  actor,
  pathname,
  consultationCount,
  onSelect,
  chatEnabled,
}: {
  actor: Actor;
  pathname: string;
  consultationCount: number;
  onSelect: () => void;
  chatEnabled: boolean;
}) {
  return (
    <nav className="grid gap-1 p-3">
      {navigationItems(actor, chatEnabled).map(({ path: href, label }) => {
        const Icon = navigationIcons[href];
        const count = href === "/consultations" ? consultationCount : 0;
        return (
          <AppLink
            key={href}
            href={href}
            onClick={onSelect}
            aria-current={pathname.startsWith(href) ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-base",
              pathname.startsWith(href)
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted",
            )}
          >
            {Icon ? (
              <Icon aria-hidden="true" className="size-5 shrink-0" />
            ) : null}
            <span className="min-w-0 flex-1">{label}</span>
            {count > 0 ? (
              <>
                {" "}
                <span className="rounded-full bg-state-caution-tint px-2 text-sm font-bold text-state-caution">
                  {count}
                </span>
              </>
            ) : null}
          </AppLink>
        );
      })}
    </nav>
  );
}

export function AppLayout({
  actor,
  pathname,
  notifications,
  counts = { consultation: 0, notification: 0 },
  onNotificationRead,
  onLogout,
  chatEnabled = true,
  initialOpen = null,
  children,
}: {
  actor: Actor;
  pathname: string;
  notifications: UserNotification[];
  counts?: { consultation: number; notification: number };
  onNotificationRead: (id: string) => void;
  onLogout: () => void;
  chatEnabled?: boolean;
  initialOpen?: "navigation" | "notifications" | "user" | null;
  children: ReactNode;
}) {
  const imageActor = actor as Actor & {
    tenantLogoUrl?: string;
    photoUrl?: string;
  };
  const [open, setOpen] = useState(initialOpen);
  const toggle = (menu: "navigation" | "notifications" | "user") =>
    setOpen((current) => (current === menu ? null : menu));
  const close = () => setOpen(null);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-1 border-b border-border bg-surface px-1 py-1 md:gap-2 md:h-14 md:px-6 md:py-0">
        <div className="flex min-w-0 items-center gap-1 md:gap-2">
          <Button
            variant="ghost"
            className="size-11 md:hidden"
            aria-label="メニュー"
            aria-expanded={open === "navigation"}
            onClick={() => toggle("navigation")}
          >
            {open === "navigation" ? <X /> : <Menu />}
          </Button>
          <span className="shrink-0 font-semibold">AI社員</span>
          {actor.tenantName ? (
            <span className="flex min-w-0 items-center gap-2 border-l border-border pl-2 text-sm text-muted-foreground md:pl-3">
              {imageActor.tenantLogoUrl ? (
                <img
                  src={imageActor.tenantLogoUrl}
                  alt={actor.tenantName}
                  className="size-7 shrink-0 object-cover"
                />
              ) : null}
              <span className="break-words">{actor.tenantName}</span>
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            aria-label={`通知 未読 ${counts.notification} 件`}
            aria-expanded={open === "notifications"}
            onClick={() => toggle("notifications")}
            className="relative size-11"
          >
            <Bell />
            {counts.notification > 0 ? (
              <span className="absolute top-0 right-0 rounded-full bg-state-warning px-1.5 text-xs font-bold text-primary-foreground">
                {counts.notification}
              </span>
            ) : null}
          </Button>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              aria-label="ユーザーメニュー"
              aria-expanded={open === "user"}
              onClick={() => toggle("user")}
              className="h-11 min-w-11 max-w-36 gap-2 px-2"
            >
              {imageActor.photoUrl ? (
                <img
                  src={imageActor.photoUrl}
                  alt={actor.name}
                  className="size-7 shrink-0 object-cover"
                />
              ) : (
                <UserRound className="size-7 shrink-0" />
              )}
              <span className="hidden truncate text-sm md:inline">
                {actor.name}
              </span>
            </Button>
            <Button
              variant="ghost"
              aria-label="ログアウト"
              onClick={onLogout}
              className="h-11 min-w-11 px-2 text-sm"
            >
              <LogOut />
              <span className="hidden md:inline">ログアウト</span>
            </Button>
          </div>
        </div>
      </header>
      {open === "notifications" ? (
        <div className="fixed top-14 right-2 z-30 w-[min(22rem,calc(100vw-1rem))] rounded-lg border border-border bg-surface p-2 shadow-lg">
          {notifications.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">
              通知はありません
            </p>
          ) : (
            <ul className="max-h-80 overflow-auto">
              {notifications.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={cn(
                      "w-full rounded-md p-3 text-left text-sm hover:bg-muted",
                      item.readAt ? "text-muted-foreground" : "font-semibold",
                    )}
                    onClick={() => onNotificationRead(item.id)}
                  >
                    {item.message}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AppLink
            href="/notifications"
            onClick={close}
            className="block border-t border-border p-2 text-center text-sm underline"
          >
            すべての通知
          </AppLink>
        </div>
      ) : null}
      {open === "user" ? (
        <div className="fixed top-14 right-2 z-30 grid w-64 gap-1 rounded-lg border border-border bg-surface p-2 shadow-lg">
          <div className="border-b border-border px-3 py-2">
            <p className="truncate text-xs text-muted-foreground">
              {actor.email}
            </p>
          </div>
          <AppLink
            href="/profile"
            onClick={close}
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted"
          >
            <UserRound className="size-4" />
            プロフィール
          </AppLink>
        </div>
      ) : null}
      <div className="flex">
        <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] max-h-[calc(100vh-3.5rem)] w-56 shrink-0 self-start overflow-y-auto border-r border-border bg-surface md:block">
          <SidebarItems
            actor={actor}
            pathname={pathname}
            consultationCount={counts.consultation}
            onSelect={close}
            chatEnabled={chatEnabled}
          />
        </aside>
        {open === "navigation" ? (
          <div className="fixed inset-x-0 top-14 bottom-0 z-20 flex md:hidden">
            <div className="w-64 border-r border-border bg-surface">
              <SidebarItems
                actor={actor}
                pathname={pathname}
                consultationCount={counts.consultation}
                onSelect={close}
                chatEnabled={chatEnabled}
              />
            </div>
            <button
              type="button"
              aria-label="メニューを閉じる"
              className="flex-1 bg-scrim"
              onClick={close}
            />
          </div>
        ) : null}
        <main className="@container mx-auto grid w-full min-w-0 max-w-[1240px] content-start gap-4 p-4 md:px-7 md:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
