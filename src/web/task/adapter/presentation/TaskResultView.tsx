import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import { StatusChip } from "../../../shared/adapter/presentation/StatusChip";
import {
  type FormFailure,
  type RevisionDraft,
  TASK_RESULT_REVISION_BODY_MAX_LENGTH,
  type TaskProgressResult,
  taskResultLines,
} from "../../../shared/domain/types";
import {
  isTableSeparatorLine,
  ResultLineText,
  resultLineIsTableHeaderOf,
  resultTableColumnCountOf,
} from "./ResultLineText";
import { reviewerDisplayNameOf } from "./reviewerDisplayName";

type LineRange = { startLine: number; endLine: number };

const lineRangeLabel = (startLine: number, endLine: number): string =>
  startLine === endLine ? `${startLine}行目` : `${startLine}〜${endLine}行目`;

function selectionNext(
  selection: LineRange | null,
  line: number,
): LineRange | null {
  if (selection === null) return { startLine: line, endLine: line };
  if (selection.startLine === selection.endLine) {
    if (selection.startLine === line) return null;
    return {
      startLine: Math.min(selection.startLine, line),
      endLine: Math.max(selection.startLine, line),
    };
  }
  return { startLine: line, endLine: line };
}

export function TaskResultView({
  result,
  actions,
  revisable,
  pending,
  failure,
  onRequestRevisions,
  initialDrafts = [],
}: {
  result: TaskProgressResult;
  actions?: ReactNode;
  revisable: boolean;
  pending: boolean;
  failure: FormFailure | null;
  onRequestRevisions: (drafts: RevisionDraft[]) => Promise<boolean>;
  initialDrafts?: RevisionDraft[];
}) {
  const [selection, setSelection] = useState<LineRange | null>(null);
  const [body, setBody] = useState("");
  const [drafts, setDrafts] = useState(() =>
    initialDrafts.map((draft, key) => ({ ...draft, key })),
  );
  const [nextKey, setNextKey] = useState(initialDrafts.length);
  const rawLines = taskResultLines(result.body);
  const tableColumnCount = resultTableColumnCountOf(rawLines);
  const lines = rawLines
    .map((text, index) => ({
      number: index + 1,
      text,
      header: resultLineIsTableHeaderOf(rawLines, index),
    }))
    .filter((line) => !isTableSeparatorLine(line.text));
  const add = () => {
    if (!selection || !body.trim()) return;
    setDrafts([...drafts, { ...selection, body: body.trim(), key: nextKey }]);
    setNextKey(nextKey + 1);
    setBody("");
  };
  const send = async () => {
    const sent = await onRequestRevisions(
      drafts.map(({ key: _key, ...draft }) => draft),
    );
    if (sent) {
      setDrafts([]);
      setSelection(null);
    }
  };
  return (
    <Card className="grid min-w-0 gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">
          成果
          <span className="ml-3 text-sm text-muted-foreground">
            版{result.version}
          </span>
        </h2>
        {actions}
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-6">
        <div className="grid min-w-0 content-start gap-4">
          <ol className="grid min-w-0 overflow-x-auto rounded-lg border border-border">
            {lines.map((line) => {
              const selected =
                selection !== null &&
                line.number >= selection.startLine &&
                line.number <= selection.endLine;
              return (
                <li
                  key={line.number}
                  className={`grid grid-cols-[44px_minmax(0,1fr)] items-center gap-2 border-t border-border first:border-t-0 ${
                    selected ? "bg-state-info-tint" : ""
                  }`}
                >
                  {revisable ? (
                    <button
                      type="button"
                      aria-label={`${line.number}行目`}
                      aria-pressed={selected}
                      className={`size-11 text-sm ${
                        selected
                          ? "bg-primary font-bold text-primary-foreground"
                          : "text-muted-foreground"
                      }`}
                      onClick={() =>
                        setSelection(selectionNext(selection, line.number))
                      }
                    >
                      {line.number}
                    </button>
                  ) : (
                    <span className="grid min-h-8 place-items-center text-sm text-muted-foreground">
                      {line.number}
                    </span>
                  )}
                  <ResultLineText
                    text={line.text}
                    columnCount={tableColumnCount}
                    header={line.header}
                  />
                </li>
              );
            })}
          </ol>
          {revisable ? (
            <div className="grid gap-2">
              {selection ? (
                <span className="text-sm font-bold">
                  {lineRangeLabel(selection.startLine, selection.endLine)}
                </span>
              ) : null}
              <Textarea
                aria-label="直してほしいこと"
                placeholder="直してほしいこと"
                className="bg-surface text-base"
                maxLength={TASK_RESULT_REVISION_BODY_MAX_LENGTH}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
              <Button
                variant="outline"
                className="h-11 justify-self-start bg-surface px-5"
                disabled={!selection || !body.trim()}
                onClick={add}
              >
                追加
              </Button>
              {drafts.length > 0 ? (
                <ul className="grid gap-2">
                  {drafts.map((draft) => (
                    <li
                      key={draft.key}
                      className="flex items-center gap-3 rounded-lg bg-background py-1 pr-1 pl-3"
                    >
                      <span className="shrink-0 text-sm font-bold">
                        {lineRangeLabel(draft.startLine, draft.endLine)}
                      </span>
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        {draft.body}
                      </span>
                      <Button
                        variant="ghost"
                        className="h-11 shrink-0 text-muted-foreground"
                        onClick={() =>
                          setDrafts(
                            drafts.filter((other) => other.key !== draft.key),
                          )
                        }
                      >
                        消す
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <Button
                variant="outline"
                className="h-11 justify-self-start border-primary bg-surface px-5 font-bold text-primary"
                disabled={pending || drafts.length === 0}
                onClick={() => void send()}
              >
                直しを頼む
              </Button>
              <FormStatus failure={failure} />
            </div>
          ) : null}
          {result.revisionRequests.length > 0 ? (
            <div className="grid gap-2">
              <h3 className="font-bold">頼んだ直し</h3>
              <ul className="grid gap-2">
                {result.revisionRequests.map((request) => (
                  <li
                    key={request.id}
                    className="grid gap-1 rounded-lg border border-border p-3"
                  >
                    <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                      {request.startLine !== null &&
                      request.endLine !== null ? (
                        <span className="font-bold text-foreground">
                          {lineRangeLabel(request.startLine, request.endLine)}
                        </span>
                      ) : null}
                      <span>{request.requesterName}</span>
                      <StatusChip
                        tone={
                          request.resolvedTaskResultId
                            ? "neutral"
                            : "consulting"
                        }
                        label={
                          request.resolvedTaskResultId ? "直した" : "直し待ち"
                        }
                      />
                    </span>
                    <span className="wrap-anywhere">{request.body}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <div className="grid min-w-0 content-start gap-4">
          <section className="grid gap-2">
            <h3 className="font-bold">根拠</h3>
            <ul className="grid gap-2">
              {result.sources.map((source) => (
                <li
                  key={source.id}
                  className="rounded-lg bg-background p-3 text-sm wrap-anywhere"
                >
                  {source.source}
                </li>
              ))}
            </ul>
            {result.sources.length === 0 ? (
              <p className="text-sm text-muted-foreground">なし</p>
            ) : null}
          </section>
          <section className="grid gap-2">
            <h3 className="font-bold">検査</h3>
            <ul className="grid gap-2">
              {result.reviews.map((review) => (
                <li
                  key={review.id}
                  className="grid gap-2 rounded-lg border border-border p-3"
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold wrap-anywhere">
                      {reviewerDisplayNameOf(review.reviewer)}
                    </span>
                    <StatusChip
                      tone={review.status === "passed" ? "working" : "stopped"}
                      label={review.status === "passed" ? "合格" : "不合格"}
                    />
                  </span>
                  {review.findings.length > 0 ? (
                    <ul className="grid gap-1 text-sm">
                      {review.findings.map((finding) => (
                        <li key={finding.id} className="flex gap-2">
                          {finding.line !== null ? (
                            <span className="shrink-0 text-muted-foreground">
                              {finding.line}行目
                            </span>
                          ) : null}
                          <span className="wrap-anywhere">{finding.body}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
            {result.reviews.length === 0 ? (
              <p className="text-sm text-muted-foreground">なし</p>
            ) : null}
          </section>
        </div>
      </div>
    </Card>
  );
}
