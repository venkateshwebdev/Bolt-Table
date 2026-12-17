# bolt-table

A high-performance, zero-dependency\* React table component. Only the rows visible in the viewport are ever in the DOM — making it fast for datasets of any size using [TanStack Virtual](https://tanstack.com/virtual).

[![npm version](https://img.shields.io/npm/v/bolt-table)](https://www.npmjs.com/package/bolt-table)
[![license](https://img.shields.io/npm/l/bolt-table)](./LICENSE)
[![github](https://img.shields.io/badge/GitHub-Source-181717?logo=github)](https://github.com/venkateshwebdev/Bolt-Table)
[![website](https://img.shields.io/badge/Docs_&_Examples-bolt--table.vercel.app-blue?logo=vercel)](https://bolt-table.vercel.app/)

---

## Features

- Row & column virtualization
- Dynamic row heights
- Drag-to-reorder columns & rows
- Column pinning, resizing, hiding, picker & persistence
- Row pinning (sticky top/bottom)
- Global search & filter builder
- Sorting (multi-sort with Shift+click)
- Filtering (text, date range, number range)
- Pagination (client or server-side)
- Row selection (checkbox / radio)
- Expandable rows & master-detail
- Conditional formatting
- Row grouping with aggregations
- Tree data (hierarchical rows)
- Editable cells (text, number, select, date, toggle)
- Shimmer loading & infinite scroll
- AI mode (natural-language queries, insights, charts)
- Status bar, toolbar customization, custom icons
- Theme support (auto / light / dark) with per-token overrides
- Mobile-friendly context menus (long-press)
- Nested / grouped columns
- Zero-config styling (no CSS imports needed), scoped per table
- Localizable UI strings

---

## Installation

```bash
npm install bolt-table @tanstack/react-virtual
```

---

## Quick start

```tsx
import { BoltTable, ColumnType } from 'bolt-table';

interface User {
  id: string;
  name: string;
  email: string;
  age: number;
}

const columns: ColumnType<User>[] = [
  { key: 'name',  dataIndex: 'name',  title: 'Name',  width: 200 },
  { key: 'email', dataIndex: 'email', title: 'Email', width: 280 },
  { key: 'age',   dataIndex: 'age',   title: 'Age',   width: 80  },
];

const data: User[] = [
  { id: '1', name: 'Alice',   email: 'alice@example.com',   age: 28 },
  { id: '2', name: 'Bob',     email: 'bob@example.com',     age: 34 },
  { id: '3', name: 'Charlie', email: 'charlie@example.com', age: 22 },
];

export default function App() {
  return (
    <BoltTable<User>
      columns={columns}
      data={data}
      rowKey="id"
    />
  );
}
```

### Next.js (App Router)

The package ships with a `"use client"` directive, so it can be imported from any file. Props that are functions (`render`, callbacks) can only be passed from Client Components, so most apps render it inside a `'use client'` component.

---

## Theming

Every color is a CSS custom property. Set one accent and everything derived from it (selection, checkboxes, sort icons, resize line, focus ring, active page…) follows. Override any individual token on top:

```tsx
<BoltTable
  theme="dark"                       // "auto" (default) | "light" | "dark"
  accentColor="#6366f1"              // any CSS color: hex, rgb(), hsl(), oklch(), var(--brand)
  themeOverrides={{
    headerBg: "#1e1b4b",
    rowSelectedBg: "rgba(99, 102, 241, 0.18)",
    sortIcon: "#f59e0b",
  }}
  columns={columns}
  data={data}
/>
```

Tokens: `accent`, `accentContrast`, `background`, `text`, `textMuted`, `border`, `danger`, `focusRing`, `headerBg`, `headerText`, `sortIcon`, `filterIcon`, `rowHoverBg`, `rowSelectedBg`, `rowSelectedHoverBg`, `pinnedColumnBg`, `pinnedRowBg`, `groupHeaderBg`, `expandedRowBg`, `checkboxBorder`, `checkboxCheckedBg`, `checkboxCheckmark`, `resizeLine`, `dragIndicator`, `menuBg`, `menuText`, `menuHoverBg`, `menuBorder`, `menuShadow`, `inputBg`, `footerBg`, `paginationActive`, `scrollbarThumb`, `shimmer`, `radius`.

The same tokens are available from CSS as `--bt-<kebab-name>` (e.g. `--bt-row-hover-bg`) on the wrapper's `className`. Built-in styles have zero specificity, so your own `classNames` (Tailwind, CSS modules…) always win without `!important`.

## Server-side data

```tsx
<BoltTable
  sortMode="server"        // table emits onSortChange / onMultiSortChange, doesn't sort
  filterMode="server"      // table emits onFilterChange / onGlobalSearchChange, doesn't filter
  paginationMode="server"  // `data` is one page; `pagination.total` is the full count
  pagination={{ current: page, pageSize: 25, total }}
  onPaginationChange={(page, size) => load(page, size)}
  …
/>
```

When a mode isn't set it is inferred as before (`onSortChange` ⇒ server sorting, etc.), with a development warning asking you to make it explicit.

## Performance

Scrolling only re-renders the rows that come into view — never the table around them — and rows that stay in view don't re-render at all. Tables with more than 30 visible columns also virtualize columns automatically (`enableColumnVirtualization={false}` opts out). Two habits keep large tables fast:

- Keep `data` and `columns` referentially stable (state, `useMemo`, or module constants). A new `columns` array is cheap, but a new `data` array re-runs search, filtering and sorting.
- Give rows a stable, unique `rowKey`.

## Localization

```tsx
<BoltTable locale={{ noData: "Keine Daten", searchPlaceholder: "Suchen…", sortAscending: "Aufsteigend" }} … />
```

See `BoltTableLocale` for every string.

---

## Documentation

For the complete guide with interactive examples, props reference, and API docs visit **[bolt-table.vercel.app](https://bolt-table.vercel.app/)**.

---

## Type exports

```ts
import type {
  ColumnType,
  ColumnContextMenuItem,
  CellContextMenuItem,
  ColumnPersistenceConfig,
  RowSelectionConfig,
  RowPinningConfig,
  ExpandableConfig,
  PaginationType,
  SortDirection,
  DataRecord,
  BoltTableIcons,
  ConditionalFormatRule,
  RowGroupingConfig,
  AggregateFunction,
  TreeDataConfig,
  ClassNamesTypes,
  StylesTypes,
  BoltTableProps,
  BoltTableTheme,
  BoltTableThemeOverrides,
  BoltTableLocale,
  DataMode,
  AIResponse,
  AIOperation,
  BoltTableAIConfig,
  BoltTableConfig,
} from 'bolt-table';
```

---

## License

MIT © [Venkatesh Sirigineedi](https://github.com/venkateshwebdev)
