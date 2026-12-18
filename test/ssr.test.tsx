import { act } from "@testing-library/react";
import React from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BoltTable } from "../src";
import type { ColumnType } from "../src";

interface Row {
  id: number;
  name: string;
  age: number;
  team: string;
}

const data: Row[] = Array.from({ length: 50 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: i % 2 ? "A" : "B" }));
const columns: ColumnType<Row>[] = [
  { key: "name", dataIndex: "name", title: "Name", pinned: "left" },
  ...Array.from({ length: 35 }, (_, i) => ({ key: `c${i}`, dataIndex: "age", title: `C${i}` })),
  { key: "team", dataIndex: "team", title: "Team", pinned: "right" },
];

describe("server rendering", () => {
  it("hydrates without mismatches", async () => {
    const element = (
      <BoltTable
        data={data}
        columns={columns}
        rowSelection={{ selectedRowKeys: [1] }}
        rowPinning={{ top: [3], bottom: [4] }}
        expandable={{ expandedRowRender: (r) => <div>details {r.name}</div> }}
        theme="auto"
        aiMode
        onAIQuery={async () => ({ operations: [], message: "" })}
        columnPersistence={{ storageKey: "ssr" }}
        showStatusBar
      />
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const html = renderToString(element);
    expect(html).toContain("Name");
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const recoverable: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, element, { onRecoverableError: (e) => recoverable.push(e) });
    });
    // (jsdom defines `window`, so the server pass also logs "useLayoutEffect does nothing on the server"; real servers don't.)
    const mismatch = errors.mock.calls
      .map((c) => String(c[0]))
      .filter((m) => !m.includes("useLayoutEffect does nothing on the server") && /did not match|hydrat/i.test(m));
    errors.mockRestore();
    expect(recoverable).toEqual([]);
    expect(mismatch).toEqual([]);
    container.remove();
  });
});
