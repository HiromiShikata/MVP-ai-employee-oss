import { useState } from "react";

import { Button } from "@/components/ui/button";

import { AppLink } from "../shared/adapter/presentation/AppLink";
import { DataState } from "../shared/adapter/presentation/DataState";
import { FormStatus } from "../shared/adapter/presentation/FormStatus";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import type { Actor, Organization } from "../shared/domain/types";
import { FileImportForm } from "./adapter/presentation/FileImportForm";
import { OrganizationForm } from "./adapter/presentation/OrganizationForm";
import { OrganizationList } from "./adapter/presentation/OrganizationList";

export function OrganizationListPage({ actor }: { actor: Actor }) {
  const organizations = useResource<{ items: Organization[] }>(
    "/api/organizations",
  );
  const [editing, setEditing] = useState<Organization | null>(null);
  const [version, setVersion] = useState(0);
  const save = useMutation<{
    code: string;
    name: string;
    parentOrganizationId: string | null;
  }>(async (input) => {
    await apiRequest(
      editing ? "PUT" : "POST",
      editing ? `/api/organizations/${editing.id}` : "/api/organizations",
      input,
    );
    setEditing(null);
    setVersion((value) => value + 1);
    await organizations.reload();
    return null;
  });
  const remove = useMutation<Organization>(async (organization) => {
    await apiRequest("DELETE", `/api/organizations/${organization.id}`);
    await organizations.reload();
    return null;
  });
  return (
    <>
      <PageHeading title="部署">
        <Button asChild variant="outline">
          <AppLink href="/organizations/import">ファイル取り込み</AppLink>
        </Button>
      </PageHeading>
      {actor.isOwner || editing ? (
        <OrganizationForm
          key={editing?.id ?? version}
          organization={editing}
          pending={save.pending}
          failure={save.failure}
          onSubmit={save.submit}
          onCancel={editing ? () => setEditing(null) : undefined}
          organizations={organizations.data?.items ?? []}
        />
      ) : null}
      <FormStatus failure={remove.failure} />
      <DataState
        loading={!organizations.data}
        error={organizations.error}
        empty={organizations.data?.items.length === 0}
        emptyText="部署はありません"
      />
      {organizations.data && organizations.data.items.length > 0 ? (
        <OrganizationList
          organizations={organizations.data.items}
          onEdit={setEditing}
          onDelete={(organization) => {
            if (window.confirm(`${organization.name} を削除しますか`)) {
              void remove.submit(organization);
            }
          }}
        />
      ) : null}
    </>
  );
}

function useFileImport(kind: "organizations" | "users") {
  return useMutation<FormData>(async (file) => {
    const result = await apiRequest<{
      status: "imported" | "already_imported";
      created: number;
      updated: number;
    }>("POST", `/api/imports/${kind}`, file);
    return result.status === "already_imported"
      ? "このファイルは取り込み済みです"
      : `追加 ${result.created} 件、更新 ${result.updated} 件`;
  });
}

export function FileImportPage({ actor }: { actor: Actor }) {
  const organizations = useFileImport("organizations");
  const users = useFileImport("users");
  return (
    <>
      <PageHeading title="ファイル取り込み" />
      {actor.isOwner ? (
        <FileImportForm
          title="部署"
          columns={[
            {
              name: "code",
              description:
                "部署コード（同じファイル内で重複不可。登録済みなら部署名を更新）",
              required: "必須",
            },
            {
              name: "parent_code",
              description: "親部署のコード（空欄は最上位）",
              required: "任意・空欄可",
            },
          ]}
          pending={organizations.pending}
          failure={organizations.failure}
          message={organizations.message}
          onSubmit={organizations.submit}
        />
      ) : null}
      <FileImportForm
        title="ユーザー"
        columns={[
          {
            name: "email",
            description: "メールアドレス（同じファイル内で重複不可）",
            required: "必須",
          },
          { name: "name", description: "氏名", required: "必須" },
          {
            name: "organization_code",
            description: "所属する部署のコード（登録済みの部署コード。空欄可）",
            required: "任意・空欄可（列は必要）",
          },
          {
            name: "role_name",
            description: "割り当てるロール名（空欄可）",
            required: "任意・空欄可（列は必要）",
          },
        ]}
        pending={users.pending}
        failure={users.failure}
        message={users.message}
        onSubmit={users.submit}
      />
    </>
  );
}

export function OrganizationImportPage({ actor }: { actor: Actor }) {
  const organizations = useFileImport("organizations");
  return (
    <>
      <PageHeading title="部署" />
      {actor.isOwner ? (
        <FileImportForm
          title="部署"
          columns={[
            {
              name: "code",
              description:
                "部署コード（同じファイル内で重複不可。登録済みなら部署名を更新）",
              required: "必須",
            },
            {
              name: "parent_code",
              description: "親部署のコード（空欄は最上位）",
              required: "任意・空欄可",
            },
          ]}
          pending={organizations.pending}
          failure={organizations.failure}
          message={organizations.message}
          onSubmit={organizations.submit}
          heading={false}
        />
      ) : null}
    </>
  );
}

export function UserImportPage({ actor: _actor }: { actor: Actor }) {
  const users = useFileImport("users");
  return (
    <>
      <PageHeading title="ユーザー" />
      <FileImportForm
        title="ユーザー"
        columns={[
          {
            name: "email",
            description: "メールアドレス（同じファイル内で重複不可）",
            required: "必須",
          },
          { name: "name", description: "氏名", required: "必須" },
          {
            name: "organization_code",
            description: "所属する部署のコード（登録済みの部署コード。空欄可）",
            required: "任意・空欄可（列は必要）",
          },
          {
            name: "role_name",
            description: "割り当てるロール名（空欄可）",
            required: "任意・空欄可（列は必要）",
          },
        ]}
        pending={users.pending}
        failure={users.failure}
        message={users.message}
        onSubmit={users.submit}
        heading={false}
      />
    </>
  );
}
