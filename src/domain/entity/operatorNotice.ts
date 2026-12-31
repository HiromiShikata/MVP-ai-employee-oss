export const OPERATOR_NOTICE_KINDS = ["benefitDeficitReached"] as const;

export type OperatorNoticeKind = (typeof OPERATOR_NOTICE_KINDS)[number];

export type OperatorNotice = {
  id: string;
  kind: OperatorNoticeKind;
  body: string;
  createdAt: string;
};
