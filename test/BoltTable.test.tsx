import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React, { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BoltTable } from "../src";
import type { ColumnType } from "../src";

afterEach(cleanup);

// An `interface` (not a type alias) on purpose: rows don't need an index signature.
interface Row {
  id: number;
  name: string;
  age: number;
  team: string;
}

const data: Row[] = [
  { id: 1, name: "Charlie", age: 30, team: "A" },
  { id: 2, name: "alice", age: 25, team: "B" },
  { id: 3, name: "Bob", age: 35, team: "A" },
];

// Column keys deliberately differ from dataIndex.
const columns: ColumnType<Row>[] = [
  { key: "col_name", dataIndex: "name", title: "Name" },
  { key: "col_age", dataIndex: "age", title: "Age" },
  { key: "col_team", dataIndex: "team", title: "Team" },
];

const bodyRows = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('[data-bt-section="body"]'));
const names = (container: HTMLElement) =>
  bodyRows(container)
    .filter((r) => !r.hasAttribute("data-bt-group-header"))
    .map((r) => r.querySelector('[data-column-key="col_name"]')!.textContent);
const header = (container: HTMLElement, key: string) =>
  container.querySelector<HTMLElement>(`[data-bt-header][data-column-key="${key}"]`)!;
const click = (el: Element, init: PointerEventInit = {}) => {
  fireEvent.pointerDown(el, { button: 0, pointerType: "mouse", ...init });
  fireEvent.pointerUp(document, { button: 0, ...init });
};

describe("BoltTable", () => {
  it("sorts by header click using dataIndex, cycling asc → desc → none", () => {
    const { container } = render(<BoltTable data={data} columns={columns} />);
    expect(names(container)).toEqual(["Charlie", "alice", "Bob"]);
    click(header(container, "col_name"));
    expect(names(container)).toEqual(["alice", "Bob", "Charlie"]);
    expect(header(container, "col_name").getAttribute("aria-sort")).toBe("ascending");
    click(header(container, "col_name"));
    expect(names(container)).toEqual(["Charlie", "Bob", "alice"]);
    click(header(container, "col_name"));
    expect(names(container)).toEqual(["Charlie", "alice", "Bob"]);
  });

  it("fires sort callbacks exactly once per click under StrictMode", () => {
    const onSortChange = vi.fn();
    const { container } = render(
      <StrictMode>
        <BoltTable data={data} columns={columns} sortMode="client" onSortChange={onSortChange} />
      </StrictMode>,
    );
    click(header(container, "col_age"));
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith("col_age", "asc");
  });

  it("renders showTotal output as-is", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: "A" }));
    render(
      <BoltTable
        data={many}
        columns={columns}
        pagination={{ pageSize: 10, showTotal: (total, [a, b]) => `Rows ${a}-${b} / ${total}` }}
      />,
    );
    expect(screen.getByText("Rows 1-10 / 40")).toBeTruthy();
    expect(screen.queryByText(/Showing/)).toBeNull();
  });

  it("keeps the pagination total in sync with filtering", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: i, name: i < 3 ? `match${i}` : `n${i}`, age: i, team: "A" }));
    render(<BoltTable data={many} columns={columns} pagination={{ pageSize: 10 }} />);
    expect(screen.getByText("1–10 of 40")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search all columns..."), { target: { value: "match" } });
    expect(screen.getByText("1–3 of 3")).toBeTruthy();
  });

  it("does not auto-paginate infinite-scroll tables", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: "A" }));
    const { rerender } = render(<BoltTable data={many} columns={columns} />);
    expect(screen.queryByRole("navigation", { name: "Pagination" })).toBeTruthy();
    rerender(<BoltTable data={many} columns={columns} onEndReached={() => {}} />);
    expect(screen.queryByRole("navigation", { name: "Pagination" })).toBeNull();
  });

  it("expands rows with numeric controlled keys and without rowExpandable", () => {
    render(
      <BoltTable
        data={data}
        columns={columns}
        expandable={{ expandedRowKeys: [3], expandedRowRender: (r) => <div>details for {r.name}</div> }}
      />,
    );
    expect(screen.getByText("details for Bob")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Expand row" }).length).toBe(2);
  });

  it("toggling one group in a default-collapsed table only expands that group", () => {
    const { container } = render(
      <BoltTable data={data} columns={columns} pagination={false} rowGrouping={{ groupBy: "col_team", defaultCollapsed: true }} />,
    );
    const groups = () =>
      Array.from(container.querySelectorAll("[data-bt-group-header]")).map(
        (g) => `${g.getAttribute("data-bt-group-header")}:${g.getAttribute("aria-expanded")}`,
      );
    expect(groups()).toEqual(["A:false", "B:false"]);
    fireEvent.click(container.querySelector('[data-bt-group-header="A"] button')!);
    expect(groups()).toEqual(["A:true", "B:false"]);
    expect(names(container)).toEqual(["Charlie", "Bob"]);
  });

  it("select-all respects filters and disabled rows and keeps other selections", () => {
    const onChange = vi.fn();
    render(
      <BoltTable
        data={data}
        columns={columns}
        rowSelection={{
          selectedRowKeys: [2],
          onChange,
          getCheckboxProps: (r) => ({ disabled: r.id === 3 }),
        }}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText("Search all columns..."), { target: { value: "bob" } });
    // Visible: Bob (disabled). Select-all has nothing selectable.
    expect((screen.getByLabelText("Select all rows") as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Search all columns..."), { target: { value: "" } });
    fireEvent.click(screen.getByLabelText("Select all rows"));
    expect(onChange).toHaveBeenLastCalledWith([2, 1], [data[1], data[0]], { type: "all" });
  });

  it("passes selected records from the whole dataset, not just the page", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: i, name: `n${i}`, age: i, team: "A" }));
    const onChange = vi.fn();
    render(<BoltTable data={many} columns={columns} pagination={{ pageSize: 10 }} rowSelection={{ selectedRowKeys: [25], onChange }} />);
    fireEvent.click(screen.getAllByLabelText("Select row")[0]);
    expect(onChange.mock.calls[0][1].map((r: Row) => r.id)).toEqual([25, 0]);
  });

  it("re-renders headers when column titles change", () => {
    const { rerender } = render(<BoltTable data={data} columns={columns} />);
    expect(screen.getByText("Name")).toBeTruthy();
    rerender(<BoltTable data={data} columns={[{ ...columns[0], title: "Nombre" }, ...columns.slice(1)]} />);
    expect(screen.getByText("Nombre")).toBeTruthy();
  });

  it("honors defaultHidden and lets a changed hidden prop win over the user's choice", () => {
    const { container, rerender } = render(
      <BoltTable data={data} columns={[columns[0], { ...columns[1], defaultHidden: true }, { ...columns[2], hidden: false }]} />,
    );
    expect(header(container, "col_age")).toBeNull();
    expect(header(container, "col_team")).toBeTruthy();
    rerender(<BoltTable data={data} columns={[columns[0], { ...columns[1], defaultHidden: true }, { ...columns[2], hidden: true }]} />);
    expect(header(container, "col_team")).toBeNull();
  });

  it("scopes styles per instance so accents don't leak between tables", () => {
    const { container } = render(
      <>
        <BoltTable data={data} columns={columns} accentColor="tomato" />
        <BoltTable data={data} columns={columns} accentColor="rgb(0 128 0)" />
      </>,
    );
    const roots = Array.from(container.querySelectorAll<HTMLElement>(":scope > [data-bt-root]"));
    expect(roots).toHaveLength(2);
    expect(roots[0].dataset.btRoot).not.toBe(roots[1].dataset.btRoot);
    expect(roots[0].style.getPropertyValue("--bt-accent")).toBe("tomato");
    expect(roots[1].style.getPropertyValue("--bt-accent")).toBe("rgb(0 128 0)");
    for (const root of roots) {
      expect(root.querySelector("style")!.textContent).toContain(`[data-bt-root="${root.dataset.btRoot}"]`);
    }
  });

  it("applies themeOverrides and legacy style shortcuts as CSS variables", () => {
    const { container } = render(
      <BoltTable
        data={data}
        columns={columns}
        themeOverrides={{ headerBg: "#111111" }}
        styles={{ pinnedBg: "#222222", rowHover: { backgroundColor: "#333333" } }}
      />,
    );
    const root = container.querySelector<HTMLElement>("[data-bt-root]")!;
    expect(root.style.getPropertyValue("--bt-header-bg")).toBe("#111111");
    expect(root.style.getPropertyValue("--bt-pinned-column-bg")).toBe("#222222");
    expect(root.style.getPropertyValue("--bt-row-hover-bg")).toBe("#333333");
  });

  it("edits a cell on double-click and coerces select values back to their type", () => {
    const onEdit = vi.fn();
    const cols: ColumnType<Row>[] = [
      ...columns,
      { key: "col_age_sel", dataIndex: "age", title: "AgeSel", editable: true, editorType: "select", editorOptions: [{ label: "Thirty", value: 30 }, { label: "Forty", value: 40 }] },
    ];
    const { container } = render(<BoltTable data={data} columns={cols} onEdit={onEdit} />);
    const cell = bodyRows(container)[0].querySelector('[data-column-key="col_age_sel"]')!;
    fireEvent.doubleClick(cell);
    const select = within(cell as HTMLElement).getByRole("combobox");
    fireEvent.change(select, { target: { value: "1" } });
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(40, data[0], "age", 0);
  });

  it("renders booleans, dates and objects instead of blank cells or crashes", () => {
    const rows = [{ id: 1, flag: false, when: new Date(2024, 0, 2), obj: { a: 1 } }];
    render(
      <BoltTable
        data={rows}
        columns={[
          { key: "flag", dataIndex: "flag", title: "Flag" },
          { key: "when", dataIndex: "when", title: "When" },
          { key: "obj", dataIndex: "obj", title: "Obj" },
        ]}
      />,
    );
    expect(screen.getByText("false")).toBeTruthy();
    expect(screen.getByText('{"a":1}')).toBeTruthy();
  });

  it("closes the header menu on Escape", () => {
    const { container } = render(<BoltTable data={data} columns={columns} />);
    fireEvent.contextMenu(header(container, "col_name"));
    expect(screen.getByRole("menu")).toBeTruthy();
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("restores persisted column state and only writes storage when it changes", () => {
    localStorage.setItem("bt_grid1", JSON.stringify({ hidden: { col_age: true }, widths: { col_name: 222 } }));
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const persistence = { storageKey: "grid1" };
    const { container, rerender } = render(<BoltTable data={data} columns={columns} columnPersistence={persistence} />);
    expect(header(container, "col_age")).toBeNull();
    expect(container.querySelector<HTMLElement>("[role=grid]")!.style.gridTemplateColumns).toContain("222px");
    const writes = setItem.mock.calls.length;
    rerender(<BoltTable data={data} columns={columns} columnPersistence={{ storageKey: "grid1" }} />);
    rerender(<BoltTable data={data} columns={columns} columnPersistence={{ storageKey: "grid1" }} />);
    expect(setItem.mock.calls.length).toBe(writes);
    setItem.mockRestore();
  });

  it("keeps the user's column order when new columns are added", () => {
    const { container, rerender } = render(<BoltTable data={data} columns={columns} />);
    const order = () => Array.from(container.querySelectorAll<HTMLElement>("[data-bt-header][data-column-key]")).map((h) => h.dataset.columnKey);
    expect(order()).toEqual(["col_name", "col_age", "col_team"]);
    rerender(<BoltTable data={data} columns={[...columns, { key: "col_id", dataIndex: "id", title: "ID" }]} />);
    expect(order()).toEqual(["col_name", "col_age", "col_team", "col_id"]);
  });

  it("fires onEndReached when rows don't fill the viewport, without looping on an exhausted source", async () => {
    const onEndReached = vi.fn();
    const { rerender } = render(<BoltTable data={data} columns={columns} onEndReached={onEndReached} />);
    await vi.waitFor(() => expect(onEndReached).toHaveBeenCalledTimes(1));
    // Server answers with no new rows.
    rerender(<BoltTable data={data} columns={columns} onEndReached={onEndReached} isLoading />);
    rerender(<BoltTable data={data} columns={columns} onEndReached={onEndReached} isLoading={false} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(onEndReached).toHaveBeenCalledTimes(1);
    // New rows arrive and still don't fill the viewport: ask again.
    const more = [...data, { id: 4, name: "Dee", age: 20, team: "B" }];
    rerender(<BoltTable data={more} columns={columns} onEndReached={onEndReached} />);
    await vi.waitFor(() => expect(onEndReached).toHaveBeenCalledTimes(2));
  });
});
