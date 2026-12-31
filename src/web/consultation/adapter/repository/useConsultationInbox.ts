import { useState } from "react";

import { useResource } from "../../../shared/adapter/repository/useResource";
import type { CustomerConsultationInboxItem } from "../../../shared/domain/types";

export const CONSULTATION_INBOX_PAGE_SIZE = 20;

export function useConsultationInbox() {
  const [offset, setOffset] = useState(0);
  const inbox = useResource<{
    items: CustomerConsultationInboxItem[];
    total: number;
  }>(
    `/api/consultations?limit=${CONSULTATION_INBOX_PAGE_SIZE}&offset=${offset}`,
  );
  return { ...inbox, offset, changeOffset: setOffset };
}
