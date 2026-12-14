import { useCallback, useMemo, useState } from "react";
import { BoltTable } from "bolt-table";
import type { ColumnType, BoltTableThemeOverrides } from "bolt-table";

interface Employee {
  key: string;
  name: string;
  age: number;
  department: string;
  salary: number;
  joinDate: string;
  status: "active" | "inactive" | "on_leave";
  email: string;
  role: string;
  rating: number;
  bio: string;
  remote: boolean;
  children?: Employee[];
}

const DEPARTMENTS = ["Engineering", "Design", "Marketing", "Sales", "HR", "Finance"];
const ROLES = ["Manager", "Senior", "Mid", "Junior", "Intern"];
const STATUSES: Employee["status"][] = ["active", "inactive", "on_leave"];
const BIOS = [
  "Short bio.",
  "Works across teams on platform reliability, mentoring and incident reviews.",
  "Leads the design system effort, partnering with engineering on accessibility, theming and documentation for every product surface.",
];

let seed = 42;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];

function generateData(count: number, prefix = ""): Employee[] {
  const firstNames = ["Alice", "Bob", "Charlie", "Diana", "Eve", "Frank", "Grace", "Henry", "Ivy", "Jack", "Karen", "Leo", "Mia", "Noah", "Olivia", "Paul", "Quinn", "Ryan", "Sara", "Tom"];
  const lastNames = ["Smith", "Johnson", "Brown", "Davis", "Wilson", "Moore", "Taylor", "Anderson", "Thomas", "Jackson"];
  return Array.from({ length: count }, (_, i) => {
    const first = pick(firstNames);
    const last = pick(lastNames);
    return {
      key: `${prefix}${i + 1}`,
      name: `${first} ${last}`,
      age: 22 + Math.floor(rand() * 40),
      department: pick(DEPARTMENTS),
      salary: 30000 + Math.floor(rand() * 120000),
      joinDate: `${2015 + Math.floor(rand() * 10)}-${String(1 + Math.floor(rand() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`,
      status: pick(STATUSES),
      email: `${first.toLowerCase()}.${last.toLowerCase()}@company.com`,
      role: pick(ROLES),
      rating: Math.round((1 + rand() * 4) * 10) / 10,
      bio: pick(BIOS),
      remote: rand() > 0.5,
    };
  });
}

const themes = {
  dark: { bg: "#0f0f0f", text: "#e0e0e0", border: "#333", inputBg: "#1a1a1a", cardBg: "#181818", muted: "#888" },
  light: { bg: "#f8f9fa", text: "#1a1a2e", border: "#ddd", inputBg: "#fff", cardBg: "#fff", muted: "#666" },
} as const;

const statusColors: Record<string, string> = { active: "#22c55e", inactive: "#ef4444", on_leave: "#f59e0b" };

const SCENARIOS = [
  "Full",
  "Zero config",
  "Grouping",
  "Tree",
  "Column groups",
  "Expand + dynamic",
  "Many columns",
  "Infinite scroll",
] as const;
type Scenario = (typeof SCENARIOS)[number];

export default function App() {
  const [data, setData] = useState(() => generateData(200));
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    new URLSearchParams(window.location.search).get("theme") === "light" ? "light" : "dark",
  );
  const [scenario, setScenario] = useState<Scenario>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("s");
    return (SCENARIOS as readonly string[]).includes(fromUrl ?? "") ? (fromUrl as Scenario) : "Full";
  });
  const [accent, setAccent] = useState("#6366f1");
  const [overrideHeader, setOverrideHeader] = useState(false);
  const t = themes[theme];

  const columns = useMemo<ColumnType<Employee>[]>(
    () => [
      { key: "name", dataIndex: "name", title: "Name", width: 180, editable: true },
      { key: "email", dataIndex: "email", title: "Email", width: 250, copy: true },
      {
        key: "department",
        dataIndex: "department",
        title: "Department",
        width: 140,
        editable: true,
        editorType: "select",
        editorOptions: DEPARTMENTS,
      },
      { key: "role", dataIndex: "role", title: "Role", width: 120 },
      { key: "age", dataIndex: "age", title: "Age", width: 80, align: "right", filterType: "numberRange", editable: true, editorType: "number" },
      {
        key: "salary",
        dataIndex: "salary",
        title: "Salary",
        width: 120,
        align: "right",
        filterType: "numberRange",
        render: (v) => `$${(v as number).toLocaleString()}`,
      },
      { key: "joinDate", dataIndex: "joinDate", title: "Join Date", width: 130, filterType: "dateRange", editable: true, editorType: "date" },
      {
        key: "status",
        dataIndex: "status",
        title: "Status",
        width: 120,
        render: (v) => {
          const s = v as string;
          return (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: statusColors[s] ?? "#888" }} />
              {s.replace("_", " ")}
            </span>
          );
        },
      },
      { key: "remote", dataIndex: "remote", title: "Remote", width: 90, align: "center", editable: true, editorType: "toggle" },
      {
        key: "rating",
        dataIndex: "rating",
        title: "Rating",
        width: 130,
        render: (v) => {
          const n = v as number;
          return (
            <span style={{ color: n >= 4 ? "#22c55e" : n >= 3 ? "#f59e0b" : "#ef4444" }}>
              {"★".repeat(Math.round(n))}
              {"☆".repeat(5 - Math.round(n))} {n.toFixed(1)}
            </span>
          );
        },
      },
    ],
    [],
  );

  const handleEdit = useCallback((value: unknown, record: Employee, dataIndex: string) => {
    setData((prev) => prev.map((r) => (r.key === record.key ? { ...r, [dataIndex]: value } : r)));
  }, []);

  const handleReorder = useCallback((from: number, to: number) => {
    setData((prev) => {
      const next = prev.slice();
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    });
  }, []);

  const themeOverrides = useMemo<BoltTableThemeOverrides | undefined>(
    () => (overrideHeader ? { headerBg: theme === "dark" ? "#1e1b4b" : "#eef2ff", sortIcon: "#f59e0b" } : undefined),
    [overrideHeader, theme],
  );

  const common = {
    theme,
    accentColor: accent,
    themeOverrides,
    styles: { wrapper: { background: t.cardBg, borderRadius: 8, border: `1px solid ${t.border}`, overflow: "hidden" } },
  } as const;

  const treeData = useMemo(
    () =>
      generateData(40).map((r, i) => ({
        ...r,
        children: i % 3 === 0 ? generateData(3, `${r.key}-`).map((c, j) => ({ ...c, children: j === 0 ? generateData(2, `${r.key}-${j}-`) : undefined })) : undefined,
      })),
    [],
  );

  const manyColumns = useMemo<ColumnType<Record<string, unknown>>[]>(
    () => [
      { key: "id", dataIndex: "id", title: "ID", width: 80, pinned: "left" },
      ...Array.from({ length: 60 }, (_, i) => ({ key: `c${i}`, dataIndex: `c${i}`, title: `Column ${i}`, width: 120 })),
      { key: "total", dataIndex: "total", title: "Total", width: 110, pinned: "right", align: "right" as const },
    ],
    [],
  );
  const manyData = useMemo(
    () =>
      Array.from({ length: 2000 }, (_, r) => {
        const row: Record<string, unknown> = { id: r + 1, total: 0 };
        for (let i = 0; i < 60; i++) row[`c${i}`] = `${r + 1}:${i}`;
        row.total = r * 7;
        return row;
      }),
    [],
  );

  const [infinite, setInfinite] = useState(() => generateData(30, "inf-"));
  const [infLoading, setInfLoading] = useState(false);
  const loadMore = useCallback(() => {
    if (infinite.length >= 150) return;
    setInfLoading(true);
    setTimeout(() => {
      setInfinite((prev) => [...prev, ...generateData(30, `inf-${prev.length}-`)]);
      setInfLoading(false);
    }, 600);
  }, [infinite.length]);

  const btn = (active: boolean): React.CSSProperties => ({
    padding: "5px 12px",
    borderRadius: 6,
    border: `1px solid ${active ? accent : t.border}`,
    background: active ? accent : t.cardBg,
    color: active ? "#fff" : t.text,
    cursor: "pointer",
    fontSize: 13,
  });

  return (
    <div style={{ minHeight: "100vh", background: t.bg, color: t.text, fontSize: 13 }}>
      <div style={{ padding: 24, maxWidth: 1400, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Bolt Table Playground</h1>
          <div style={{ flex: 1 }} />
          <label style={{ display: "flex", alignItems: "center", gap: 6, color: t.muted }}>
            Accent
            <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, color: t.muted }}>
            <input type="checkbox" checked={overrideHeader} onChange={(e) => setOverrideHeader(e.target.checked)} />
            Override header + sort icon
          </label>
          <button type="button" style={btn(false)} onClick={() => setTheme((p) => (p === "dark" ? "light" : "dark"))}>
            {theme === "dark" ? "☀️ Light" : "🌙 Dark"}
          </button>
        </div>
        <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
          {SCENARIOS.map((s) => (
            <button key={s} type="button" style={btn(s === scenario)} onClick={() => setScenario(s)}>
              {s}
            </button>
          ))}
        </div>

        <div style={{ height: "72vh" }} data-scenario={scenario}>
          {scenario === "Full" && (
            <BoltTable<Employee>
              {...common}
              data={data}
              columns={columns}
              rowKey="key"
              enableRowAnimation
              multiSort
              showStatusBar
              enableFilterBuilder
              rowPinning
              rowDragEnabled
              onRowReorder={handleReorder}
              rowSelection={{
                type: "checkbox",
                selectedRowKeys: selectedKeys,
                onChange: (keys) => setSelectedKeys(keys),
                getCheckboxProps: (r) => ({ disabled: r.status === "inactive" && r.age > 55 }),
              }}
              pagination={{ pageSize: 50, pageSizeOptions: [25, 50, 100, 200] }}
              onEdit={handleEdit}
              conditionalFormatting={[
                { columns: ["salary"], condition: (v) => (v as number) > 120000, style: { color: "#22c55e", fontWeight: 600 } },
                { condition: (_v, r) => (r as Employee).status === "inactive", style: { opacity: 0.55 }, applyToRow: true },
              ]}
              masterDetail={(record, close) => (
                <div style={{ padding: 8 }}>
                  <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 600 }}>{record.name}</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 12 }}>
                    {Object.entries(record).map(([k, v]) => (
                      <div key={k}>
                        <span style={{ color: t.muted }}>{k}: </span>
                        <span style={{ fontWeight: 500 }}>{String(v)}</span>
                      </div>
                    ))}
                  </div>
                  <button type="button" style={{ ...btn(false), marginTop: 12 }} onClick={close}>
                    Close
                  </button>
                </div>
              )}
            />
          )}

          {scenario === "Zero config" && <BoltTable<Employee> data={data} columns={columns.slice(0, 7)} rowKey="key" theme={theme} />}

          {scenario === "Grouping" && (
            <BoltTable<Employee>
              {...common}
              data={data}
              columns={columns}
              rowKey="key"
              pagination={false}
              rowSelection={{ selectedRowKeys: selectedKeys, onChange: (keys) => setSelectedKeys(keys) }}
              rowGrouping={{ groupBy: "department", defaultCollapsed: true, aggregations: { salary: "avg", age: "max", key: "count" } }}
            />
          )}

          {scenario === "Tree" && (
            <BoltTable<Employee>
              {...common}
              data={treeData}
              columns={columns}
              rowKey="key"
              pagination={false}
              treeData={{ defaultExpandAll: true }}
              rowSelection={{ selectedRowKeys: selectedKeys, onChange: (keys) => setSelectedKeys(keys) }}
            />
          )}

          {scenario === "Column groups" && (
            <BoltTable<Employee>
              {...common}
              data={data}
              rowKey="key"
              rowSelection={{ selectedRowKeys: selectedKeys, onChange: (keys) => setSelectedKeys(keys) }}
              columns={[
                { key: "name", dataIndex: "name", title: "Name", width: 180, pinned: "left" },
                {
                  key: "contact",
                  title: "Contact",
                  children: [
                    { key: "email", dataIndex: "email", title: "Email", width: 240 },
                    { key: "remote", dataIndex: "remote", title: "Remote", width: 90 },
                  ],
                },
                {
                  key: "work",
                  title: "Work",
                  children: [
                    { key: "department", dataIndex: "department", title: "Department", width: 140 },
                    {
                      key: "comp",
                      title: "Compensation",
                      children: [
                        { key: "salary", dataIndex: "salary", title: "Salary", width: 120, align: "right" },
                        { key: "rating", dataIndex: "rating", title: "Rating", width: 100, align: "right" },
                      ],
                    },
                  ],
                },
                { key: "joinDate", dataIndex: "joinDate", title: "Join Date", width: 130, pinned: "right" },
              ]}
            />
          )}

          {scenario === "Expand + dynamic" && (
            <BoltTable<Employee>
              {...common}
              data={data}
              columns={[...columns.slice(0, 4), { key: "bio", dataIndex: "bio", title: "Bio", width: 260 }, ...columns.slice(4, 7)]}
              rowKey="key"
              enableDynamicRowHeight
              rowPinning={{ top: ["1"], bottom: ["2"] }}
              expandable={{
                rowExpandable: (r) => r.status !== "inactive",
                expandedRowRender: (r) => (
                  <div style={{ display: "grid", gap: 6 }}>
                    <strong>{r.name}</strong>
                    <span>{r.bio}</span>
                    <span>
                      {r.role} · {r.department}
                    </span>
                  </div>
                ),
              }}
            />
          )}

          {scenario === "Many columns" && (
            <BoltTable
              {...common}
              data={manyData}
              columns={manyColumns}
              enableColumnVirtualization
              rowPinning={{ top: [1] }}
              pagination={false}
            />
          )}

          {scenario === "Infinite scroll" && (
            <BoltTable<Employee>
              {...common}
              data={infinite}
              columns={columns}
              rowKey="key"
              isLoading={infLoading}
              onEndReached={loadMore}
              showStatusBar
            />
          )}
        </div>
      </div>
    </div>
  );
}
