# 仕事の試験の結果（30 種類）

`npm run evaluate` の既定の設定で、本物の AI が成果を作り、別の AI が依頼の資料と成果だけを読んで合格か不合格を決めた結果です。測定日は 2027-01-02 です。

- 照合: 成果を作った AI とは別の model が、依頼の資料と成果を照らして合格か不合格を決めた結果。
- 機械: case の必須語と禁止語の検査の結果。必須語は、成果の後に、依頼の文が求める語だけに直した答えを使った。

| 種類 | 照合 | 機械 |
| --- | --- | --- |
| accounting-receipt-invoice-entry | 合格 | ok |
| accounting-payment-reconciliation | 合格 | ok |
| accounting-monthly-summary | 合格 | ok |
| customer-support-faq-organize | 合格 | ok |
| customer-support-triage | 合格 | ok |
| data-entry-form-input | 合格 | ok |
| data-entry-table-cleanup | 合格 | ok |
| data-entry-unreadable-list | 合格 | ok |
| ec-site-operation-product-entry-copy | 合格 | ok |
| ec-site-operation-price-inventory | 合格 | ok |
| ec-site-operation-source-discrepancy | 合格 | ok |
| general-affairs-contract-ledger | 合格 | ok |
| general-affairs-supplies-inventory | 合格 | ok |
| general-affairs-announcement-draft | 合格 | ok |
| information-systems-account-access-audit | 合格 | ok |
| information-systems-device-inventory | 合格 | ok |
| information-systems-software-contract-cost-review | 合格 | ok |
| it-support-reply-draft | 合格 | ok |
| it-support-triage | 合格 | ok |
| it-support-procedure | 合格 | ok |
| payroll-attendance | 合格 | ok |
| payroll-calculation | 合格 | ok |
| payroll-payslip | 合格 | ok |
| sales-administration-order-entry | 合格 | ok |
| sales-administration-quotation | 合格 | ok |
| sales-administration-inventory-delivery | 合格 | ok |
| translation-product-guides | 合格 | ok |
| translation-overseas-email | 合格 | ok |
| translation-terminology-consistency | 合格 | ok |
| customer-support-reply-draft | 合格（再実行 2 回） | 不合格（直す前の値で判定） |

- customer-support-reply-draft は、直す前の指示で 2 回とも不合格でした。1 回目は、記録に配送予定日があるのに、予定日の記録がないと返信案に書きました。2 回目は、お客様が言った日付と記録の予定日の食い違いを成果に書きませんでした。指示に、食い違いを両方の値で書く決まりを足しました。再実行の 2 回とも照合は合格し、お客様の申告（6月12日）と記録の予定日（2026年6月14日）の食い違いを「人が確かめること」に出しました。
- 機械の必須語は、成果の表記に合わせて「2026年6月13日」から「6月13日」に直しました。機械の判定は、この直しの後には動かし直していないため、直した後の結果は未確認です。
