import { describe, expect, it } from "vitest";

import { sanitizeOperations, sanitizeStyle } from "../src/ai";
import { getPageItems } from "../src/components/Footer";
import { buildStylesheet } from "../src/stylesheet";
import {
  buildHeaderLayout,
  compareValues,
  describeFilter,
  formatRange,
  matchColumnFilter,
  parseRange,
  sortRows,
  toDateKey,
} from "../src/utils";

const cols = new Map<string, any>([
  ["c_name", { key: "c_name", dataIndex: "name", title: "Name" }],
  ["c_age", { key: "c_age", dataIndex: "age", title: "Age" }],
]);

describe("sortRows", () => {
  const rows = [
    { name: "item10", age: 30 },
    { name: "item9", age: null },
    { name: "Item2", age: 10 },
  ];

  it("reads the column's dataIndex, not its key", () => {
    expect(sortRows(rows, [{ key: "c_age", direction: "asc" }], cols).map((r) => r.age)).toEqual([10, 30, null]);
  });

  it("keeps empty values last in both directions", () => {
    expect(sortRows(rows, [{ key: "c_age", direction: "desc" }], cols).map((r) => r.age)).toEqual([30, 10, null]);
  });

  it("uses natural, case-insensitive string order", () => {
    expect(sortRows(rows, [{ key: "c_name", direction: "asc" }], cols).map((r) => r.name)).toEqual([
      "Item2",
      "item9",
      "item10",
    ]);
  });

  it("is stable and supports multiple sort keys", () => {
    const data = [
      { name: "b", age: 1 },
      { name: "a", age: 1 },
      { name: "c", age: 0 },
    ];
    const sorted = sortRows(
      data,
      [
        { key: "c_age", direction: "asc" },
        { key: "c_name", direction: "asc" },
      ],
      cols,
    );
    expect(sorted.map((r) => r.name)).toEqual(["c", "a", "b"]);
  });

  it("uses custom sorters with whole records", () => {
    const custom = new Map([["c_name", { key: "c_name", dataIndex: "name", title: "", sorter: (a: any, b: any) => a.name.length - b.name.length }]]);
    expect(sortRows(rows, [{ key: "c_name", direction: "desc" }], custom as any)[0].name).toBe("item10");
  });

  it("compares dates and booleans by value", () => {
    expect(compareValues(new Date(2020, 0, 2), new Date(2020, 0, 1))).toBeGreaterThan(0);
    expect(compareValues(true, false)).toBeGreaterThan(0);
  });

  it("orders exactly like a direct comparator sort on messy data", () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pool = ["a", "A", "b", "item2", "Item10", "item10", "ä", "", " ", null, undefined];
    const data = Array.from({ length: 600 }, (_, i) => ({
      id: i,
      name: pool[Math.floor(rand() * pool.length)],
      age: rand() < 0.15 ? null : Math.floor(rand() * 8),
    }));
    // Reference: the straightforward stable comparator sort.
    const reference = (sorts: { key: string; direction: "asc" | "desc" }[]) =>
      [...data].sort((a: any, b: any) => {
        for (const s of sorts) {
          const field = cols.get(s.key).dataIndex;
          const av = a[field];
          const bv = b[field];
          const dir = s.direction === "asc" ? 1 : -1;
          const cmp = av == null || bv == null ? (av == null ? (bv == null ? 0 : 1) : -1) : compareValues(av, bv) * dir;
          if (cmp !== 0) return cmp;
        }
        return 0;
      });
    const cases: { key: string; direction: "asc" | "desc" }[][] = [
      [{ key: "c_name", direction: "asc" }],
      [{ key: "c_name", direction: "desc" }],
      [{ key: "c_age", direction: "desc" }],
      [{ key: "c_age", direction: "asc" }, { key: "c_name", direction: "desc" }],
      [{ key: "c_name", direction: "asc" }, { key: "c_age", direction: "asc" }],
    ];
    for (const sorts of cases) {
      expect(sortRows(data, sorts, cols).map((r) => r.id)).toEqual(reference(sorts).map((r) => r.id));
    }
  });
});

describe("column filters", () => {
  const record = { name: "Alice", age: 42, joined: new Date(2024, 2, 5), iso: "2024-03-05T10:00:00Z" };

  it("default substring filter reads dataIndex", () => {
    expect(matchColumnFilter(cols.get("c_name"), "c_name", "lic", record)).toBe(true);
    expect(matchColumnFilter(cols.get("c_name"), "c_name", "bob", record)).toBe(false);
  });

  it("supports operator prefixes", () => {
    expect(matchColumnFilter(cols.get("c_age"), "c_age", "gte:42", record)).toBe(true);
    expect(matchColumnFilter(cols.get("c_age"), "c_age", "lt:42", record)).toBe(false);
  });

  it("number ranges accept open ends", () => {
    const col = { key: "age", dataIndex: "age", title: "", filterType: "numberRange" as const };
    expect(matchColumnFilter(col, "age", "40..", record)).toBe(true);
    expect(matchColumnFilter(col, "age", "..41", record)).toBe(false);
  });

  it("date ranges are inclusive and work with Date objects and ISO strings", () => {
    const d = { key: "joined", dataIndex: "joined", title: "", filterType: "dateRange" as const };
    const s = { key: "iso", dataIndex: "iso", title: "", filterType: "dateRange" as const };
    expect(matchColumnFilter(d, "joined", "2024-03-05..2024-03-05", record)).toBe(true);
    expect(matchColumnFilter(s, "iso", "2024-03-05..", record)).toBe(true);
    expect(matchColumnFilter(s, "iso", "..2024-03-04", record)).toBe(false);
  });

  it("clearing both range ends clears the filter", () => {
    expect(formatRange("", "")).toBe("");
    expect(formatRange("1", "")).toBe("1..");
    expect(parseRange("..5")).toEqual(["", "5"]);
  });

  it("describes filters in human terms", () => {
    const labels = { from: "From", to: "To", min: "Min", max: "Max" };
    expect(describeFilter({ filterType: "numberRange" }, "10..20", labels)).toBe("10 – 20");
    expect(describeFilter({ filterType: "numberRange" }, "10..", labels)).toBe("≥ 10");
    expect(describeFilter({ filterType: "dateRange" }, "..2024-01-01", labels)).toBe("To 2024-01-01");
    expect(describeFilter(undefined, "abc", labels)).toBe('"abc"');
  });

  it("normalizes dates to local day keys", () => {
    expect(toDateKey("2024-01-31T23:00:00Z")).toBe("2024-01-31");
    expect(toDateKey(new Date(2024, 0, 2))).toBe("2024-01-02");
    expect(toDateKey("not a date")).toBeNull();
  });
});

describe("header layout", () => {
  it("supports arbitrary nesting depth", () => {
    const layout = buildHeaderLayout([
      { key: "a", title: "A" },
      {
        key: "g1",
        title: "G1",
        children: [
          { key: "b", title: "B" },
          { key: "g2", title: "G2", children: [{ key: "c", title: "C" }] },
        ],
      },
    ]);
    expect(layout.depth).toBe(3);
    expect(layout.leafLevel.get("a")).toBe(0);
    expect(layout.leafLevel.get("c")).toBe(2);
    expect(layout.parentOf.get("c")).toBe("g2");
    expect(layout.groups.map((g) => [g.key, g.level, g.leafKeys])).toEqual([
      ["g2", 1, ["c"]],
      ["g1", 0, ["b", "c"]],
    ]);
  });
});

describe("pagination", () => {
  it("always renders at most 7 slots and never hides a single page behind an ellipsis", () => {
    for (let total = 1; total <= 30; total++) {
      for (let current = 1; current <= total; current++) {
        const items = getPageItems(current, total);
        expect(items.length).toBeLessThanOrEqual(7);
        expect(items).toContain(current);
        expect(items[0]).toBe(1);
        expect(items.at(-1)).toBe(total);
        const nums = items.filter((i): i is number => typeof i === "number");
        for (let i = 1; i < items.length; i++) {
          if (typeof items[i] === "string") {
            const before = items[i - 1] as number;
            const after = items[i + 1] as number;
            expect(after - before).toBeGreaterThan(2);
          }
        }
        expect(new Set(nums).size).toBe(nums.length);
      }
    }
  });
});

describe("AI output sanitizing", () => {
  it("drops non-allow-listed properties and URL-bearing values", () => {
    expect(
      sanitizeStyle({
        backgroundColor: "rgba(0,0,0,0.1)",
        background: "url(https://evil.example/x.png)",
        position: "fixed",
        color: "red",
      }),
    ).toEqual({ backgroundColor: "rgba(0,0,0,0.1)", color: "red" });
  });

  it("drops malformed operations", () => {
    const ops = sanitizeOperations([
      { type: "filter", conditions: [{ column: "a", op: "eq", value: 1 }, null, { nope: 1 }] },
      { type: "explode" },
      { type: "sort" },
      { type: "setPage", page: "3" },
      null,
    ]);
    expect(ops).toEqual([
      { type: "filter", conditions: [{ column: "a", op: "eq", value: 1 }], logic: "and" },
      { type: "setPage", page: 3 },
    ]);
  });
});

describe("stylesheet", () => {
  const css = buildStylesheet(":r1:", false);

  it("scopes every rule to one table instance", () => {
    const selectors = css
      .split("\n")
      .filter((l) => l.includes("{") && !l.startsWith("@") && !/^\s*(from|to|\d|0%)/.test(l));
    for (const line of selectors) expect(line).toContain('[data-bt-root=":r1:"]');
  });

  it("keeps pseudo-elements outside :where()", () => {
    expect(css).not.toMatch(/:where\([^)]*::/);
    expect(css).toContain(")::after");
  });

  it("derives accent colors with color-mix instead of hex-alpha concatenation", () => {
    expect(css).toContain("--bt-row-selected-bg:color-mix(in srgb, var(--bt-accent) 8%, transparent)");
    expect(css).not.toMatch(/var\(--bt-accent\)[0-9a-f]{2}\b/);
  });
});
