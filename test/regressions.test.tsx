import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BoltTable } from "../src";
import type { AIResponse, ColumnType } from "../src";
import { buildSystemPrompt, evaluateCondition, sanitizeStyle } from "../src/ai";
import { computeAggregate, valueToText } from "../src/utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

interface Row {
  id: number;
  name: string;
  age: number | null;
  team: string;
  children?: Row[];
}

const data: Row[] = [
  { id: 1, name: "Charlie", age: 30, team: "A" },
  { id: 2, name: "alice", age: 25, team: "B" },
  { id: 3, name: "Bob", age: 35, team: "A" },
];

const columns: ColumnType<Row>[] = [
  { key: "col_name", dataIndex: "name", title: "Name" },
  { key: "col_age", dataIndex: "age", title: "Age" },
  { key: "col_team", dataIndex: "team", title: "Team" },
];

const header = (c: HTMLElement, key: string) =>
  c.querySelector<HTMLElement>(`[data-bt-header][data-column-key="${key}"]`);
const bodyRows = (c: HTMLElement) =>
  Array.from(c.querySelectorAll<HTMLElement>(':scope [role="grid"] > [data-bt-body] > [data-bt-row]'));
const names = (c: HTMLElement) =>
  bodyRows(c)
    .filter((r) => !r.hasAttribute("data-bt-group-header"))
    .map((r) => r.querySelector('[data-column-key="col_name"]')!.textContent);
const click = (el: Element, init: PointerEventInit = {}) => {
  fireEvent.pointerDown(el, { button: 0, pointerType: "mouse", ...init });
  fireEvent.pointerUp(document, { button: 0, ...init });
};
const openAI = () => {
  fireEvent.click(screen.getByText("Ask AI"));
  return screen.getByPlaceholderText("Ask AI anything about your data...");
};
const askAI = async (query: string) => {
  const input = openAI();
  fireEvent.change(input, { target: { value: query } });
  await act(async () => {
    fireEvent.keyDown(input, { key: "Enter" });
  });
};

describe("filter builder", () => {
  it("keeps focus in the value input while typing", () => {
    render(<BoltTable data={data} columns={columns} enableFilterBuilder />);
    fireEvent.click(screen.getByText("Filters"));
    const input = screen.getByPlaceholderText("Enter value...") as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: "a" } });
    expect(document.activeElement).toBe(input);
  });

  it("lists hidden columns so their rules stay visible", () => {
    render(<BoltTable data={data} columns={[columns[0], { ...columns[1], hidden: true }, columns[2]]} enableFilterBuilder />);
    fireEvent.click(screen.getByText("Filters"));
    expect(screen.getByRole("option", { name: "Age" })).toBeTruthy();
  });
});

describe("column persistence", () => {
  it("applies saved layouts to columns that arrive after mount and keeps them in storage", () => {
    localStorage.setItem("bt_t1", JSON.stringify({ widths: { col_name: 333 }, hidden: { col_team: true } }));
    const { container, rerender } = render(<BoltTable data={data} columns={[]} columnPersistence={{ storageKey: "t1" }} />);
    rerender(<BoltTable data={data} columns={columns} columnPersistence={{ storageKey: "t1" }} />);
    expect(header(container, "col_team")).toBeNull();
    expect(container.querySelector<HTMLElement>("[role=grid]")!.style.gridTemplateColumns).toContain("333px");
    const saved = JSON.parse(localStorage.getItem("bt_t1")!);
    expect(saved.widths.col_name).toBe(333);
    expect(saved.hidden.col_team).toBe(true);
  });

  it("keeps saved entries for columns that haven't appeared yet", () => {
    localStorage.setItem("bt_t2", JSON.stringify({ hidden: { col_team: true, col_later: true } }));
    const { container, rerender } = render(<BoltTable data={data} columns={columns} columnPersistence={{ storageKey: "t2" }} />);
    fireEvent.contextMenu(header(container, "col_age")!);
    fireEvent.click(screen.getByText("Hide Column"));
    expect(JSON.parse(localStorage.getItem("bt_t2")!).hidden).toEqual({ col_team: true, col_later: true, col_age: true });
    rerender(
      <BoltTable
        data={data}
        columns={[...columns, { key: "col_later", dataIndex: "id", title: "Later" }]}
        columnPersistence={{ storageKey: "t2" }}
      />,
    );
    expect(header(container, "col_later")).toBeNull();
  });

  it("starts from the column props when switching to a storage key with nothing saved", () => {
    localStorage.setItem("bt_a", JSON.stringify({ hidden: { col_team: true } }));
    const { container, rerender } = render(<BoltTable data={data} columns={columns} columnPersistence={{ storageKey: "a" }} />);
    expect(header(container, "col_team")).toBeNull();
    rerender(<BoltTable data={data} columns={columns} columnPersistence={{ storageKey: "b" }} />);
    expect(header(container, "col_team")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("bt_a")!).hidden).toEqual({ col_team: true });
  });

  it("ignores malformed saved values", () => {
    localStorage.setItem("bt_bad", JSON.stringify({ widths: { col_name: "wide", col_age: -5 }, hidden: { col_team: "yes" }, order: [1, null] }));
    const { container } = render(<BoltTable data={data} columns={columns} columnPersistence={{ storageKey: "bad" }} />);
    expect(header(container, "col_team")).toBeTruthy();
    expect(container.querySelector<HTMLElement>("[role=grid]")!.style.gridTemplateColumns).not.toContain("NaN");
  });
});

describe("toolbar and menus", () => {
  it("moves focus into the column picker", () => {
    render(<BoltTable data={data} columns={columns} />);
    fireEvent.click(screen.getByText("Columns"));
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
  });

  it("lets a hidden pinned column be shown again from the picker", () => {
    render(<BoltTable data={data} columns={[columns[0], { ...columns[1], pinned: "left", hidden: true }, columns[2]]} />);
    fireEvent.click(screen.getByText("Columns"));
    const ageBox = screen.getByRole("dialog").querySelectorAll<HTMLInputElement>("input[type=checkbox]")[1];
    expect(ageBox.disabled).toBe(false);
  });

  it("opens the header menu on ctrl+click (macOS) without sorting", () => {
    const { container } = render(<BoltTable data={data} columns={columns} />);
    const h = header(container, "col_name")!;
    fireEvent.pointerDown(h, { button: 0, pointerType: "mouse", ctrlKey: true });
    fireEvent.contextMenu(h, { ctrlKey: true });
    fireEvent.pointerUp(document, { button: 0, ctrlKey: true });
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(h.getAttribute("aria-sort")).toBeNull();
  });

  it("doesn't sort when a pinned header is dragged and released elsewhere", () => {
    const { container } = render(<BoltTable data={data} columns={[{ ...columns[0], pinned: "left" }, columns[1], columns[2]]} />);
    const h = header(container, "col_name")!;
    fireEvent.pointerDown(h, { button: 0, pointerType: "mouse", clientX: 10, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 400, clientY: 300 });
    fireEvent.pointerUp(document, { button: 0, clientX: 400, clientY: 300 });
    expect(h.getAttribute("aria-sort")).toBeNull();
  });

  it("applies a range filter only on Apply, not on every keystroke", () => {
    const onFilterChange = vi.fn();
    const { container } = render(
      <BoltTable
        data={data}
        columns={[columns[0], { ...columns[1], filterType: "numberRange" }, columns[2]]}
        filterMode="client"
        onFilterChange={onFilterChange}
      />,
    );
    fireEvent.contextMenu(header(container, "col_age")!);
    fireEvent.click(screen.getByText("Filter Column"));
    fireEvent.change(screen.getByLabelText("Min"), { target: { value: "30" } });
    expect(onFilterChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Apply"));
    expect(onFilterChange).toHaveBeenCalledWith({ col_age: "30.." });
    expect(names(container)).toEqual(["Charlie", "Bob"]);
  });
});

describe("AI", () => {
  it("routes AI sorts through the table's sort, so a header click replaces it and clearing undoes it", async () => {
    const onAIQuery = vi.fn(async (): Promise<AIResponse> => ({
      operations: [{ type: "sort", column: "age", direction: "desc" }],
      message: "ok",
    }));
    const { container } = render(<BoltTable data={data} columns={columns} aiMode onAIQuery={onAIQuery} />);
    await askAI("sort by age");
    await waitFor(() => expect(names(container)).toEqual(["Bob", "Charlie", "alice"]));
    expect(header(container, "col_age")!.getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(screen.getByText("Clear"));
    expect(names(container)).toEqual(["Charlie", "alice", "Bob"]);

    await askAI("sort by age again");
    await waitFor(() => expect(names(container)).toEqual(["Bob", "Charlie", "alice"]));
    click(header(container, "col_name")!);
    expect(names(container)).toEqual(["alice", "Bob", "Charlie"]);
  });

  it("ignores a response that arrives after the AI bar was closed", async () => {
    let resolve!: (v: AIResponse) => void;
    const onAIQuery = vi.fn(() => new Promise<AIResponse>((r) => (resolve = r)));
    const { container } = render(<BoltTable data={data} columns={columns} aiMode onAIQuery={onAIQuery} />);
    await askAI("team A");
    fireEvent.click(screen.getByLabelText("Close AI"));
    await act(async () => {
      resolve({ operations: [{ type: "filter", conditions: [{ column: "team", op: "eq", value: "A" }] }], message: "m" });
    });
    expect(names(container)).toEqual(["Charlie", "alice", "Bob"]);
  });

  it("lands on the page the AI asked for even when it also filters", async () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: i % 2 ? "A" : "B" }));
    const onAIQuery = vi.fn(async (): Promise<AIResponse> => ({
      operations: [{ type: "filter", conditions: [{ column: "team", op: "eq", value: "A" }] }, { type: "setPage", page: 2 }],
      message: "ok",
    }));
    const onPaginationChange = vi.fn();
    const { container } = render(
      <BoltTable data={many} columns={columns} aiMode onAIQuery={onAIQuery} pagination={{ pageSize: 10 }} onPaginationChange={onPaginationChange} />,
    );
    await askAI("odd rows, page 2");
    await waitFor(() => expect(container.querySelector('[aria-current="page"]')?.textContent).toBe("2"));
    expect(onPaginationChange).toHaveBeenLastCalledWith(2, 10);
    expect(names(container)[0]).toBe("n21");
  });

  it("saves the query that produced the applied result", async () => {
    localStorage.setItem("bt-ai-filters", JSON.stringify([{ label: "high value", query: "high value", operations: [] }]));
    render(<BoltTable data={data} columns={columns} aiMode onAIQuery={async () => ({ operations: [], message: "ok" })} />);
    await askAI("show active");
    fireEvent.click(screen.getByTitle("Saved AI filters"));
    fireEvent.click(screen.getByText("high value"));
    fireEvent.click(screen.getByText("Save Filter"));
    const saved = JSON.parse(localStorage.getItem("bt-ai-filters")!);
    expect(saved.at(-1)).toMatchObject({ label: "high value", query: "high value" });
  });

  it("survives corrupt saved filters", () => {
    localStorage.setItem("bt-ai-filters", JSON.stringify([null, 5, { label: "ok", query: "q", operations: [] }, { label: "no ops" }]));
    render(<BoltTable data={data} columns={columns} aiMode onAIQuery={async () => ({ operations: [], message: "" })} />);
    fireEvent.click(screen.getByTitle("Saved AI filters"));
    expect(screen.getByText("ok")).toBeTruthy();
    expect(screen.queryByText("no ops")).toBeNull();
  });

  it("rejects style values that could load resources", () => {
    expect(sanitizeStyle({ background: "u\\72l(https://evil.example/x)" })).toEqual({});
    expect(sanitizeStyle({ background: 'image-set("https://evil.example/x.png" 1x)' })).toEqual({});
    expect(sanitizeStyle({ background: "image-set(a.png 1x)" })).toEqual({});
    expect(sanitizeStyle({ background: "url(x)" })).toEqual({});
    expect(sanitizeStyle({ color: "rgba(255, 0, 0, 0.2)", background: "linear-gradient(red, blue)" })).toEqual({
      color: "rgba(255, 0, 0, 0.2)",
      background: "linear-gradient(red, blue)",
    });
  });

  it("compares empty values and dates sensibly", () => {
    const lt = { column: "age", op: "lt", value: 10 } as const;
    expect(evaluateCondition(lt, { age: null })).toBe(false);
    expect(evaluateCondition(lt, { age: "" })).toBe(false);
    expect(evaluateCondition(lt, { age: 5 })).toBe(true);
    expect(evaluateCondition(lt, { age: "5" })).toBe(true);
    expect(evaluateCondition({ column: "d", op: "gt", value: "2024-01-01" }, { d: "2024-06-01" })).toBe(true);
    expect(evaluateCondition({ column: "d", op: "lte", value: "2024-01-01" }, { d: new Date(2023, 5, 1) })).toBe(true);
  });

  it("rebuilds the prompt when column state changes", () => {
    const rows = [{ a: 1 }];
    buildSystemPrompt([{ key: "a", title: "A" }], rows);
    const prompt = buildSystemPrompt([{ key: "a", title: "A", hidden: true, width: 300 }], rows);
    expect(prompt).toContain("hidden: true");
    expect(prompt).toContain("w:300");
  });
});

describe("rows", () => {
  it("does not offer a drag grip on pinned rows", () => {
    const { container } = render(
      <BoltTable data={data} columns={columns} rowDragEnabled onRowReorder={() => {}} rowPinning={{ top: [3] }} />,
    );
    const grip = (row: Element) => row.querySelector('[data-column-key="__drag__"] [title="Drag to reorder row"]');
    expect(grip(container.querySelector('[data-bt-section="top"]')!)).toBeNull();
    expect(grip(bodyRows(container)[0])).toBeTruthy();
  });

  it("keeps a nested table's clicks to itself", () => {
    const outerClick = vi.fn();
    const innerClick = vi.fn();
    const inner = [{ id: 10, name: "inner", age: 1, team: "Z" }];
    const { container } = render(
      <BoltTable
        data={data}
        columns={columns}
        onRowClick={outerClick}
        expandable={{
          defaultExpandedRowKeys: [1],
          expandedRowRender: () => <BoltTable data={inner} columns={columns} onRowClick={innerClick} />,
        }}
      />,
    );
    const innerCell = Array.from(container.querySelectorAll<HTMLElement>('[data-column-key="col_name"]')).find(
      (c) => c.textContent === "inner",
    )!;
    fireEvent.click(innerCell);
    expect(innerClick).toHaveBeenCalledTimes(1);
    expect(innerClick.mock.calls[0][0]).toBe(inner[0]);
    expect(outerClick).not.toHaveBeenCalled();
  });

  it("reports row keys by position in `data`, including null entries", () => {
    const onChange = vi.fn();
    const rows = [null, { name: "a", age: 1, team: "A" }, { name: "b", age: 2, team: "B" }] as unknown as Row[];
    render(<BoltTable data={rows} columns={columns} rowKey="missing" rowSelection={{ selectedRowKeys: [], onChange }} />);
    fireEvent.click(screen.getAllByLabelText("Select row")[0]);
    expect(onChange.mock.calls[0][0]).toEqual([1]);
  });

  it("searches, filters and sorts every level of tree data", () => {
    const tree: Row[] = [
      { id: 1, name: "Zed", age: 50, team: "A", children: [
        { id: 11, name: "Mia", age: 30, team: "A" },
        { id: 12, name: "Ann", age: 20, team: "B", children: [{ id: 121, name: "Deep", age: 5, team: "B" }] },
      ] },
      { id: 2, name: "Bob", age: 40, team: "B" },
    ];
    const { container } = render(<BoltTable data={tree} columns={columns} treeData={{}} pagination={false} />);
    const search = screen.getByPlaceholderText("Search all columns...");
    // A deep match shows its ancestors, opened, and nothing else.
    fireEvent.change(search, { target: { value: "deep" } });
    expect(names(container)).toEqual(["Zed", "Ann", "Deep"]);
    // A matching parent keeps its children (collapsed until opened).
    fireEvent.change(search, { target: { value: "zed" } });
    expect(names(container)).toEqual(["Zed"]);
    fireEvent.click(screen.getByRole("button", { name: "Expand row" }));
    expect(names(container)).toEqual(["Zed", "Mia", "Ann"]);
    // Paths opened by a filter can still be collapsed.
    fireEvent.change(search, { target: { value: "deep" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Collapse row" })[0]);
    expect(names(container)).toEqual(["Zed"]);
    // Back to the user's own expansion state (Zed was opened by hand above).
    fireEvent.change(search, { target: { value: "" } });
    expect(names(container)).toEqual(["Zed", "Mia", "Ann", "Bob"]);
    // Sorting orders siblings at every level.
    click(header(container, "col_name")!);
    expect(names(container)).toEqual(["Bob", "Zed", "Ann", "Mia"]);
    // Hierarchy is exposed to assistive tech.
    expect(bodyRows(container).map((r) => r.getAttribute("aria-level"))).toEqual(["1", "1", "2", "2"]);
    expect(bodyRows(container)[1].getAttribute("aria-expanded")).toBe("true");
  });

  it("can't drag rows while the table is sorted", () => {
    const { container } = render(<BoltTable data={data} columns={columns} rowDragEnabled onRowReorder={() => {}} />);
    const grips = () => container.querySelectorAll('[data-column-key="__drag__"] [title="Drag to reorder row"]').length;
    expect(grips()).toBe(3);
    click(header(container, "col_age")!);
    expect(grips()).toBe(0);
  });

  it("passes the caller's own tree records to callbacks", () => {
    const child: Row = { id: 11, name: "kid", age: 3, team: "A" };
    const tree: Row[] = [{ id: 10, name: "parent", age: 40, team: "A", children: [child] }];
    const onRowClick = vi.fn();
    render(<BoltTable data={tree} columns={columns} treeData={{ defaultExpandAll: true }} onRowClick={onRowClick} />);
    fireEvent.click(screen.getByText("kid"));
    expect(onRowClick.mock.calls[0][0]).toBe(child);
    expect(Object.keys(child)).toEqual(["id", "name", "age", "team"]);
  });

  it("loads lazy cells once per record, across re-renders", async () => {
    const lazyLoad = vi.fn(async (r: Row) => `lazy-${r.id}`);
    const cols: ColumnType<Row>[] = [...columns, { key: "lazy", title: "Lazy", lazyLoad }];
    const { rerender } = render(<BoltTable data={data} columns={cols} treeData={{}} />);
    await screen.findByText("lazy-1");
    rerender(<BoltTable data={data} columns={[...cols]} treeData={{}} />);
    rerender(<BoltTable data={data} columns={[...cols]} treeData={{}} />);
    await screen.findByText("lazy-1");
    expect(lazyLoad).toHaveBeenCalledTimes(3);
  });

  it("expands rows that load after mount with defaultExpandAllRows", () => {
    const expandable = { defaultExpandAllRows: true, expandedRowRender: (r: Row) => <div>details {r.name}</div> };
    const { rerender } = render(<BoltTable data={[]} columns={columns} expandable={expandable} />);
    rerender(<BoltTable data={data} columns={columns} expandable={expandable} />);
    expect(screen.getByText("details Bob")).toBeTruthy();
    expect(screen.getByText("details Charlie")).toBeTruthy();
  });

  it("applies row-level conditional formatting rules that name columns", () => {
    const { container } = render(
      <BoltTable
        data={data}
        columns={columns}
        conditionalFormatting={[{ columns: ["col_age"], condition: (v) => v === 25, className: "hit", applyToRow: true }]}
      />,
    );
    expect(bodyRows(container).map((r) => r.classList.contains("hit"))).toEqual([false, true, false]);
  });

  it("gives every row a unique key when ids repeat", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dupes = [
      { id: "1__2" as unknown as number, name: "x", age: 1, team: "A" },
      { id: 1, name: "y", age: 2, team: "A" },
      { id: 1, name: "z", age: 3, team: "A" },
      { id: "1__dup1" as unknown as number, name: "w", age: 4, team: "A" },
    ];
    const { container } = render(<BoltTable data={dupes} columns={columns} />);
    const keys = bodyRows(container).map((r) => r.dataset.rowKey);
    expect(new Set(keys).size).toBe(4);
    expect(error.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(false);
    error.mockRestore();
    warn.mockRestore();
  });

  it("closes the master-detail panel when its row is removed", () => {
    const { rerender } = render(<BoltTable data={data} columns={columns} masterDetail={(r) => <div>detail of {r.name}</div>} />);
    fireEvent.click(screen.getByText("Bob"));
    expect(screen.getByText("detail of Bob")).toBeTruthy();
    rerender(<BoltTable data={data.slice(0, 2)} columns={columns} masterDetail={(r) => <div>detail of {r.name}</div>} />);
    expect(screen.queryByText("detail of Bob")).toBeNull();
  });
});

describe("editing", () => {
  it("doesn't overwrite a value that matches no select option when the editor is dismissed", () => {
    const onEdit = vi.fn();
    const rows = [{ id: 1, name: "x", age: 1, team: "A", status: null }];
    const cols = [{ key: "status", dataIndex: "status", title: "Status", editable: true, editorType: "select" as const, editorOptions: ["Open", "Closed"] }];
    const { container } = render(<BoltTable data={rows} columns={cols} onEdit={onEdit} />);
    const cell = container.querySelector('[data-bt-cell][data-column-key="status"]')!;
    fireEvent.doubleClick(cell);
    fireEvent.blur(cell.querySelector("select")!);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("edits columns that only have a key", () => {
    const onEdit = vi.fn();
    const { container } = render(<BoltTable data={data} columns={[{ key: "name", title: "Name", editable: true }]} onEdit={onEdit} />);
    const cell = container.querySelector('[data-bt-cell][data-column-key="name"]')!;
    fireEvent.doubleClick(cell);
    const input = cell.querySelector("input")!;
    fireEvent.change(input, { target: { value: "Zed" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onEdit).toHaveBeenCalledWith("Zed", data[0], "name", 0);
  });

  it("returns a Date from the date editor when the cell held a Date", () => {
    const onEdit = vi.fn();
    const rows = [{ id: 1, when: new Date(2024, 0, 2) }];
    const { container } = render(
      <BoltTable data={rows} columns={[{ key: "when", dataIndex: "when", title: "When", editable: true, editorType: "date" }]} onEdit={onEdit} />,
    );
    const cell = container.querySelector('[data-bt-cell][data-column-key="when"]')!;
    fireEvent.doubleClick(cell);
    const input = cell.querySelector("input")!;
    fireEvent.change(input, { target: { value: "2024-03-05" } });
    fireEvent.keyDown(input, { key: "Enter" });
    const value = onEdit.mock.calls[0][0];
    expect(value).toBeInstanceOf(Date);
    expect([value.getFullYear(), value.getMonth(), value.getDate()]).toEqual([2024, 2, 5]);
  });
});

describe("sorting, filtering, pagination", () => {
  it("searches columns without a dataIndex and skips hidden columns", () => {
    const cols: ColumnType<Row>[] = [{ key: "name", title: "Name" }, { key: "team", title: "Team", hidden: true }];
    const { container } = render(<BoltTable data={data} columns={cols} />);
    fireEvent.change(screen.getByPlaceholderText("Search all columns..."), { target: { value: "bob" } });
    expect(bodyRows(container)).toHaveLength(1);
    fireEvent.change(screen.getByPlaceholderText("Search all columns..."), { target: { value: "B" } });
    // "B" matches Bob and alice? No: only names are searched — team "B" (hidden) must not match.
    expect(bodyRows(container).map((r) => r.textContent)).toEqual(["Bob"]);
  });

  it("narrows and widens search results correctly as the query changes", () => {
    const words = ["lagos", "lag", "lima", "oslo", "lagoon", "LAGOS"];
    const rows = Array.from({ length: 60 }, (_, i) => ({ id: i, name: `${words[i % words.length]}-${i}`, age: i, team: i % 3 ? "x" : "lago" }));
    const { container } = render(<BoltTable data={rows} columns={columns} pagination={false} />);
    const search = screen.getByPlaceholderText("Search all columns...");
    const expected = (q: string) =>
      rows
        .filter((r) => [r.name, r.age, r.team].some((v) => String(v).toLowerCase().includes(q.toLowerCase())))
        .map((r) => r.name);
    for (const q of ["l", "la", "lag", "lago", "lagos", "lago", "lagX", "o", "os", "oslo", "", "1", "12"]) {
      fireEvent.change(search, { target: { value: q } });
      const shown = bodyRows(container).map((r) => r.querySelector('[data-column-key="col_name"]')!.textContent);
      expect(shown, `query "${q}"`).toEqual(expected(q).slice(0, shown.length));
      expect(container.querySelector('[role="grid"]')!.getAttribute("aria-rowcount")).toBe(String(expected(q).length + 1));
    }
  });

  it("drops the sort of a column that is removed from `columns`", () => {
    const onSortChange = vi.fn();
    const { container, rerender } = render(<BoltTable data={data} columns={columns} sortMode="client" onSortChange={onSortChange} />);
    click(header(container, "col_age")!);
    expect(names(container)).toEqual(["alice", "Charlie", "Bob"]);
    rerender(<BoltTable data={data} columns={[columns[0], columns[2]]} sortMode="client" onSortChange={onSortChange} />);
    expect(names(container)).toEqual(["Charlie", "alice", "Bob"]);
    expect(onSortChange).toHaveBeenLastCalledWith("col_age", null);
  });

  it("tells the parent when the current page stops existing", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: "A" }));
    const onPaginationChange = vi.fn();
    const { container, rerender } = render(
      <BoltTable data={many} columns={columns} pagination={{ pageSize: 10, current: 3 }} onPaginationChange={onPaginationChange} />,
    );
    rerender(
      <BoltTable data={many.slice(0, 12)} columns={columns} pagination={{ pageSize: 10, current: 3 }} onPaginationChange={onPaginationChange} />,
    );
    expect(onPaginationChange).toHaveBeenCalledTimes(1);
    expect(onPaginationChange).toHaveBeenLastCalledWith(2, 10);
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe("2");
  });

  it("lets static pagination props be changed from the footer", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: "A" }));
    const onPaginationChange = vi.fn();
    const { container } = render(
      <BoltTable data={many} columns={columns} pagination={{ current: 1, pageSize: 10 }} onPaginationChange={onPaginationChange} />,
    );
    fireEvent.change(screen.getByLabelText("10 / page"), { target: { value: "25" } });
    expect(screen.getByText("1–25 of 60")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByText("26–50 of 60")).toBeTruthy();
    expect(onPaginationChange).toHaveBeenLastCalledWith(2, 25);
    expect(names(container)[0]).toBe("n25");
  });

  it("keeps a parent that updates the pagination props in control", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: "A" }));
    function Controlled() {
      const [page, setPage] = React.useState(1);
      return (
        <>
          <button type="button" onClick={() => setPage(3)}>jump</button>
          <BoltTable data={many} columns={columns} pagination={{ current: page, pageSize: 10 }} onPaginationChange={(p) => setPage(p)} />
        </>
      );
    }
    render(<Controlled />);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByText("11–20 of 60")).toBeTruthy();
    fireEvent.click(screen.getByText("jump"));
    expect(screen.getByText("21–30 of 60")).toBeTruthy();
  });

  it("numbers rows across pages for assistive tech", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: "A" }));
    const { container } = render(<BoltTable data={many} columns={columns} pagination={{ pageSize: 10, current: 2 }} />);
    const grid = container.querySelector('[role="grid"]')!;
    expect(grid.getAttribute("aria-rowcount")).toBe("31");
    expect(bodyRows(container)[0].getAttribute("aria-rowindex")).toBe("12");
    const headerRow = grid.querySelector(':scope > [role="row"]')!;
    expect(headerRow.querySelectorAll('[role="columnheader"]').length).toBe(3);
  });

  it("applies hidden/pinned set on a column group to its leaves", () => {
    const { container } = render(
      <BoltTable
        data={data}
        columns={[
          columns[0],
          { key: "grp", title: "Group", hidden: true, children: [columns[1], columns[2]] },
        ]}
      />,
    );
    expect(header(container, "col_age")).toBeNull();
    expect(header(container, "col_team")).toBeNull();
  });

  it("groups very large datasets without overflowing the call stack", () => {
    const big = Array.from({ length: 200_000 }, (_, i) => ({ id: i, name: `n${i}`, age: i % 7, team: "A" }));
    expect(() =>
      render(
        <BoltTable
          data={big}
          columns={columns}
          pagination={false}
          rowGrouping={{ groupBy: "col_team", aggregations: { col_age: "max" } }}
        />,
      ),
    ).not.toThrow();
    expect(screen.getByText("(200000)")).toBeTruthy();
  });
});

describe("rendering performance", () => {
  it("scrolling re-renders the rows, not the table", () => {
    // The status bar renders with the table itself, so its render prop counts table renders.
    let tableRenders = 0;
    const statusBarContent = () => {
      tableRenders++;
      return null;
    };
    const many = Array.from({ length: 500 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: "A" }));
    const { container } = render(
      <BoltTable data={many} columns={columns} pagination={false} showStatusBar statusBarContent={statusBarContent} />,
    );
    const scroller = container.querySelector<HTMLElement>("[data-bt-scroll]")!;
    const before = tableRenders;
    const firstRow = () => bodyRows(container)[0].dataset.rowKey;
    const initial = firstRow();
    for (const top of [400, 2000, 6000]) {
      act(() => {
        scroller.scrollTop = top;
        scroller.dispatchEvent(new Event("scroll"));
      });
    }
    expect(firstRow()).not.toBe(initial);
    expect(tableRenders).toBe(before);
  });

  it("doesn't re-render cells when the parent re-renders with equal inline config", () => {
    let cellRenders = 0;
    const cols: ColumnType<Row>[] = [
      {
        ...columns[0],
        render: (v) => {
          cellRenders++;
          return String(v);
        },
      },
      columns[1],
    ];
    const view = () => (
      <BoltTable
        data={data}
        columns={cols}
        styles={{ cell: { color: "red" }, header: { fontWeight: 700 } }}
        classNames={{ row: "r" }}
        locale={{ noData: "Nothing" }}
      />
    );
    const { rerender } = render(view());
    const before = cellRenders;
    rerender(view());
    rerender(view());
    expect(cellRenders).toBe(before);
  });

  it("re-sorts only when something the sort reads changes", () => {
    let comparisons = 0;
    const sorter = (a: Row, b: Row) => {
      comparisons++;
      return (a.age ?? 0) - (b.age ?? 0);
    };
    const cols = (): ColumnType<Row>[] => [columns[0], { ...columns[1], sorter }, columns[2]];
    const { container, rerender } = render(<BoltTable data={data} columns={cols()} />);
    click(header(container, "col_age")!);
    const after = comparisons;
    rerender(<BoltTable data={data} columns={cols()} />);
    rerender(<BoltTable data={data} columns={cols()} />);
    expect(comparisons).toBe(after);
  });
});

describe("utils", () => {
  it("aggregates huge groups", () => {
    const values = Array.from({ length: 300_000 }, (_, i) => i);
    expect(computeAggregate(values, "max")).toBe(299_999);
    expect(computeAggregate(values, "min")).toBe(0);
  });

  it("formats cell values as text the way cells display them", () => {
    expect(valueToText({ a: 1 })).toBe('{"a":1}');
    expect(valueToText(false)).toBe("false");
    expect(valueToText(null)).toBe("");
    expect(valueToText(() => 1)).toBe("");
    expect(valueToText([1, { b: 2 }])).toBe('1, {"b":2}');
  });
});
