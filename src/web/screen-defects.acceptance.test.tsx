import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resourceData = vi.hoisted(() => ({
  current: new Map<string, unknown>(),
}));

vi.mock("./shared/adapter/repository/useResource", () => ({
  useResource: (path: string | null) => ({
    data: path ? (resourceData.current.get(path) ?? null) : null,
    error: null,
    reload: async () => undefined,
  }),
}));
vi.mock("./shared/adapter/repository/apiClient", () => ({
  apiRequest: vi.fn(async () => null),
}));

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  FormData: dom.window.FormData,
  File: dom.window.File,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
const { cleanup, fireEvent, render, screen } = await import(
  "@testing-library/react"
);

import { FileImportPage } from "./organization";
import { TenantSettingsPage } from "./tenantSettings";

const actor = {
  id: "actor",
  name: "担当者",
  email: "actor@example.test",
  tenantId: "tenant",
  tenantName: "テナント",
  isSuperAdmin: false,
  isOwner: true,
  permissions: ["organization_management", "tenant_settings"],
} as const;

beforeEach(() => {
  resourceData.current = new Map([]);
  window.history.replaceState(null, "", "/");
});

afterEach(() => cleanup());

describe("organization import and tenant settings", () => {
  it("uses 会社の設定 as the tenant settings heading", () => {
    resourceData.current.set("/api/settings", { name: "海野制作株式会社" });

    render(<TenantSettingsPage />);

    expect(screen.getByRole("heading", { name: "会社の設定" })).toBeTruthy();
  });

  it("explains every organization and user CSV column and keeps its name visible", () => {
    render(<FileImportPage actor={actor} />);

    for (const text of [
      "code",
      "部署コード",
      "必須",
      "name",
      "部署名",
      "email",
      "メールアドレス",
      "氏名",
      "organization_code",
      "所属する部署のコード",
      "任意",
      "空欄可",
    ]) {
      expect(screen.getAllByText(new RegExp(text))).not.toHaveLength(0);
    }
  });
});

describe("FileField", () => {
  it("shows Japanese empty, selected, and reset states", async () => {
    const { FileField } = await import(
      "./shared/adapter/presentation/FileField"
    );
    render(
      <form>
        <FileField id="file" name="file" label="ファイル" />
      </form>,
    );
    expect(screen.getByText("ファイルを選択")).toBeTruthy();
    expect(screen.getByText("選択されていません")).toBeTruthy();
    const input = screen.getByLabelText("ファイル") as HTMLInputElement;
    const file = new File(["body"], "sample.csv", { type: "text/csv" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByText("sample.csv")).toBeTruthy();
    fireEvent.reset(input.form as HTMLFormElement);
    expect(screen.getByText("選択されていません")).toBeTruthy();
  });

  it("is used by organization CSV import", async () => {
    const { FileField } = await import(
      "./shared/adapter/presentation/FileField"
    );
    expect(FileField).toBeTypeOf("function");
    render(<FileImportPage actor={actor} />);
    const inputs = screen.getAllByLabelText("CSV ファイル（UTF-8）");
    expect(inputs.map((input) => (input as HTMLInputElement).type)).toEqual([
      "file",
      "file",
    ]);
  });
});
