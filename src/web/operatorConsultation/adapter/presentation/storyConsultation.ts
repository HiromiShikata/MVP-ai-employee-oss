import type {
  OperatorConsultationSummary,
  OperatorConsultationView,
} from "../../domain/consultation";

export const storyNow = new Date("2026-12-30T03:00:00.000Z");

export const storyConsultations: OperatorConsultationSummary[] = [
  {
    id: "stock-sync",
    tenantName: "海野制作株式会社",
    occupationName: "オープン系エンジニア",
    taskTitle: "在庫の連携を、1 時間ごとから即時に変える",
    reason: "decisionNeeded",
    createdAt: "2026-12-30T00:55:00.000Z",
  },
  {
    id: "delivery-reply",
    tenantName: "海野制作株式会社",
    occupationName: "カスタマーサポート",
    taskTitle: "配送日の変更に返信する",
    reason: "sourceMissing",
    createdAt: "2026-12-30T02:28:00.000Z",
  },
  {
    id: "order-csv",
    tenantName: "海野制作株式会社",
    occupationName: "オープン系エンジニア",
    taskTitle: "注文 CSV の項目を追加する",
    reason: "ambiguousRequest",
    createdAt: "2026-12-30T02:53:00.000Z",
  },
];

export const storyConsultationDetail: OperatorConsultationView = {
  id: "stock-sync",
  tenantName: "海野制作株式会社",
  occupationName: "オープン系エンジニア",
  taskTitle: "在庫の連携を、1 時間ごとから即時に変える",
  reason: "decisionNeeded",
  createdAt: "2026-12-30T00:55:00.000Z",
  status: "open",
  answerAvailable: true,
  messages: [
    {
      id: "question",
      author: "employee",
      body: "即時連携は問い合わせが 1 日 24 回から約 3,000 回に増えます。変わった商品だけを即時に送る方法と、5 分ごとにまとめる方法があります。",
      createdAt: "2026-12-30T00:56:00.000Z",
    },
    {
      id: "reply",
      author: "operator",
      body: "負荷を抑えるにはどちらがよいですか？",
      createdAt: "2026-12-30T01:14:00.000Z",
    },
    {
      id: "answer",
      author: "employee",
      body: "5 分ごとの一括送信は問い合わせを抑えられます。商品単位の即時送信は差分検知の確認が必要です。",
      createdAt: "2026-12-30T01:26:00.000Z",
    },
  ],
};
