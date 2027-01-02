import { useState } from "react";
import type { AuditLogListItem } from "@/domain/usecase/auditLogUseCase";
import { DataState } from "../shared/adapter/presentation/DataState";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { useResource } from "../shared/adapter/repository/useResource";
import {
  AuditLogFilters,
  type AuditLogFilterValues,
} from "./adapter/presentation/AuditLogFilters";
import { AuditLogList } from "./adapter/presentation/AuditLogList";
import { auditLogQueryString } from "./auditLogQuery";

type AuditLogResponse = {
  items: AuditLogListItem[];
  total: number;
  actors: { id: string; name: string }[];
};

const emptyFilters: AuditLogFilterValues = {
  fromDate: "",
  toDate: "",
  userId: "",
  operation: "",
};

export function AuditLogPage({
  initialData,
}: {
  initialData?: AuditLogResponse;
} = {}) {
  const [filters, setFilters] = useState(emptyFilters);
  const query = auditLogQueryString(filters);
  const logs = useResource<AuditLogResponse>(
    initialData ? null : `/api/audit-logs${query ? `?${query}` : ""}`,
  );
  const data = initialData ?? logs.data;
  return (
    <>
      <PageHeading title="操作の記録" />
      <AuditLogFilters
        values={filters}
        actors={data?.actors ?? []}
        onChange={setFilters}
      />
      <DataState
        loading={!data}
        error={logs.error}
        empty={data?.items.length === 0}
        emptyText="操作の記録はありません"
      />
      {data && data.items.length > 0 ? (
        <AuditLogList items={data.items} />
      ) : null}
    </>
  );
}
