import { useState } from "react";
import { EmployeePortrait } from "../employee/adapter/presentation/EmployeeFigure";
import { occupationFigureOf } from "../employee/domain/occupationFigure";
import { DataState } from "../shared/adapter/presentation/DataState";
import { FormStatus } from "../shared/adapter/presentation/FormStatus";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import type { Organization } from "../shared/domain/types";
import { ChannelTargetForm } from "./adapter/presentation/ChannelTargetForm";
import { ExternalServiceAccountCard } from "./adapter/presentation/ExternalServiceAccountCard";
import {
  type AccountTargetView,
  type ChannelOption,
  type EmployeeAccountItem,
  SLACK_SERVICE,
  selectedTargetsOf,
} from "./domain/employeeAccount";

function selectedOf(item: EmployeeAccountItem | null): Record<string, string> {
  if (item === null) return {};
  return Object.fromEntries(
    item.targets.map((target: AccountTargetView) => [
      target.externalChannelId,
      target.organizationId,
    ]),
  );
}

export function EmployeeAccountsPage({ employeeId }: { employeeId: string }) {
  const employee = useResource<{
    employee: {
      id: string;
      name: string;
      occupationName?: string;
      occupationId?: string;
      photoKey: string | null;
    };
  }>(`/api/employees/${employeeId}`);
  const accounts = useResource<{ items: EmployeeAccountItem[] }>(
    `/api/employees/${employeeId}/external-service-accounts`,
  );
  const organizations = useResource<{ items: Organization[] }>(
    "/api/organizations",
  );
  const slackItem =
    accounts.data?.items.find(
      (item) => item.account.externalServiceId === SLACK_SERVICE.id,
    ) ?? null;
  const [channelsOpen, setChannelsOpen] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const channels = useResource<{ items: ChannelOption[] }>(
    channelsOpen && slackItem
      ? `/api/employees/${employeeId}/external-service-accounts/${slackItem.account.id}/channels`
      : null,
  );

  const connect = useMutation<void>(async () => {
    const started = await apiRequest<{ authorizeUrl: string }>(
      "POST",
      `/api/employees/${employeeId}/external-services/slack/connect`,
    );
    window.location.assign(started.authorizeUrl);
    return null;
  });

  const save = useMutation<void>(async () => {
    if (slackItem === null) return null;
    const channelOptions = channels.data?.items ?? [];
    await apiRequest(
      "PUT",
      `/api/employees/${employeeId}/external-service-accounts/${slackItem.account.id}/targets`,
      { targets: selectedTargetsOf(selected, channelOptions) },
    );
    await accounts.reload();
    return "保存しました";
  });

  const openChannels = () => {
    if (!channelsOpen) setSelected(selectedOf(slackItem));
    setChannelsOpen(!channelsOpen);
  };

  if (accounts.data === null) {
    return (
      <>
        <PageHeading title="アカウント" />
        <DataState
          loading={accounts.error === null}
          error={accounts.error}
          empty={false}
          emptyText=""
        />
      </>
    );
  }

  return (
    <div className="grid min-w-0 gap-4">
      <PageHeading title="アカウント" />
      {employee.data ? (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3">
          <EmployeePortrait
            name={employee.data.employee.name}
            figure={occupationFigureOf(
              employee.data.employee.occupationName ?? "",
            )}
            photoUrl={
              employee.data.employee.photoKey
                ? `/api/employees/${employeeId}/photo`
                : null
            }
            className="h-16 w-12"
          />
          <div>
            <h2 className="font-semibold">{employee.data.employee.name}</h2>
            <p className="text-sm text-muted-foreground">
              {employee.data.employee.occupationName ?? ""}
            </p>
          </div>
        </div>
      ) : null}
      <ExternalServiceAccountCard
        serviceName={SLACK_SERVICE.name}
        item={slackItem}
        onConnect={() => void connect.submit(undefined)}
        onChooseChannels={openChannels}
        channelsOpen={channelsOpen}
        pending={connect.pending}
      >
        {channels.data === null || channels.data.items.length === 0 ? (
          <DataState
            loading={channels.data === null && channels.error === null}
            error={channels.error}
            empty={channels.data !== null}
            emptyText="参加しているチャンネルがありません"
          />
        ) : (
          <ChannelTargetForm
            channels={channels.data.items}
            organizations={organizations.data?.items ?? []}
            selected={selected}
            pending={save.pending}
            failure={save.failure}
            onToggle={(channelId, checked) =>
              setSelected((current) => {
                const next = { ...current };
                if (checked) next[channelId] = next[channelId] ?? "";
                else delete next[channelId];
                return next;
              })
            }
            onOrganizationChange={(channelId, organizationId) =>
              setSelected((current) => ({
                ...current,
                [channelId]: organizationId,
              }))
            }
            onSave={() => void save.submit(undefined)}
          />
        )}
      </ExternalServiceAccountCard>
      <FormStatus failure={connect.failure} message={null} />
      <FormStatus failure={null} message={save.message} />
    </div>
  );
}
