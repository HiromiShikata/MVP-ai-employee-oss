import { DomainError } from "../entity/domainError";

export function listPageValidate(page: {
  limit: number;
  offset: number;
}): void {
  if (!Number.isInteger(page.limit) || page.limit < 1 || page.limit > 100) {
    throw new DomainError(
      "invalid",
      "表示件数は 1 から 100 で指定してください",
    );
  }
  if (!Number.isInteger(page.offset) || page.offset < 0) {
    throw new DomainError("invalid", "表示の位置が正しくありません");
  }
}
