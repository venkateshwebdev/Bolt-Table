"use client";

import type {
  AICondition,
  AIFilterOperation,
  AIOperation,
  AIPinColumnOperation,
  AIReorderColumnsOperation,
  AIResizeColumnOperation,
  AIResponse,
  AISetPageOperation,
  AISortOperation,
  AIStyleOperation,
  AICellStyleOperation,
  BoltTableAIConfig,
  ColumnType,
  DataRecord,
} from "./types";

function detectColumnType(
  key: string,
  data: DataRecord[],
): { type: string; sample: string } {
  const values: unknown[] = [];
  for (let i = 0; i < Math.min(data.length, 20); i++) {
    const v = data[i]?.[key];
    if (v != null) values.push(v);
  }
  if (values.length === 0) return { type: "unknown", sample: "" };

  const allNumbers = values.every((v) => typeof v === "number");
  const allBooleans = values.every((v) => typeof v === "boolean");

  const uniqueVals = [...new Set(values.map(String))];
  const sampleStr =
    uniqueVals.length <= 8
      ? uniqueVals.join(", ")
      : uniqueVals.slice(0, 6).join(", ") + "...";

  if (allBooleans) return { type: "boolean", sample: sampleStr };
  if (allNumbers) {
    const nums = values as number[];
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    return { type: "number", sample: `range ${min}–${max}` };
  }
  return { type: "string", sample: sampleStr };
}

/** Prompt cache keyed by the data array identity, so tables never share or reuse stale prompts. */
const promptCache = new WeakMap<object, { fingerprint: string; prompt: string }>();

function buildSchemaFingerprint<T extends DataRecord>(
  columns: ColumnType<T>[],
  dataLen: number,
): string {
  // Everything the prompt prints about a column, so hiding/resizing/pinning invalidates the cache.
  return JSON.stringify([
    dataLen,
    columns
      .filter((c) => c.key !== "__select__" && c.key !== "__expand__")
      .map((c) => [c.key, c.dataIndex ?? null, typeof c.title === "string" ? c.title : null, c.width ?? null, c.pinned ?? null, !!c.hidden]),
  ]);
}

export function buildSystemPrompt<T extends DataRecord>(
  columns: ColumnType<T>[],
  data: T[],
): string {
  const fingerprint = buildSchemaFingerprint(columns, data.length);
  const cached = promptCache.get(data);
  if (cached?.fingerprint === fingerprint) {
    return cached.prompt;
  }

  const cols = columns.filter((c) => c.key !== "__select__" && c.key !== "__expand__");
  const schema = cols.map((c) => {
    const key = c.dataIndex ?? c.key;
    const title = typeof c.title === "string" ? c.title : c.key;
    const info = detectColumnType(key, data);
    const w = c.width ?? 150;
    const pin = c.pinned ? `, pinned: "${c.pinned}"` : "";
    const hidden = c.hidden ? ", hidden: true" : "";
    const vals = info.sample ? "|vals: " + info.sample : "";
    return `  ${c.key}|${key}|"${title}"|${info.type}|w:${w}${pin}${hidden}${vals}`;
  }).join("\n");

  const sample = data.slice(0, 3).map((row) => {
    const obj: Record<string, unknown> = {};
    for (const col of cols) {
      const di = col.dataIndex ?? col.key;
      obj[di] = row[di];
    }
    return obj;
  });

  const prompt = `Data table AI. Respond ONLY with valid JSON, no markdown/explanation.

SCHEMA (key|dataIndex|title|type|width|flags|sample):
${schema}

SAMPLE (${sample.length}/${data.length} rows):
${JSON.stringify(sample)}

COLUMN ORDER: [${cols.map((c) => `"${c.key}"`).join(",")}]

OPS (combine any):
filter: {type:"filter",conditions:[{column:"<dataIndex>",op:"<op>",value:<v>}],logic:"and"|"or"}
sort: {type:"sort",column:"<dataIndex>",direction:"asc"|"desc"}
rowStyle: {type:"rowStyle",conditions:[...],logic:"and"|"or",style:{cssProp:"val"}}
cellStyle: {type:"cellStyle",column:"<dataIndex>",conditions:[...],logic:"and"|"or",style:{cssProp:"val"}}
hideColumns: {type:"hideColumns",columns:["key",...]}
showColumns: {type:"showColumns",columns:["key",...]}
resizeColumn: {type:"resizeColumn",column:"<key>",width:<px>}
reorderColumns: {type:"reorderColumns",order:["key1","key2",...]}  (full column order)
pinColumn: {type:"pinColumn",column:"<key>",pinned:"left"|"right"|false}
setPage: {type:"setPage",page:<number>}

OPS: eq,neq,gt,gte,lt,lte,contains,notContains,startsWith,endsWith,in,notIn

FORMAT: {"operations":[...],"message":"brief description"}

RULES:
- Use dataIndex for data ops, key for column ops (hide/show/resize/reorder/pin).
- Colors: semi-transparent rgba. CSS props: camelCase.
- reorderColumns: provide FULL ordered array of ALL visible column keys.
- resizeColumn width: integer pixels (min 40, max 800).
- Combine multiple ops freely. Message: concise plain English.`;

  promptCache.set(data, { fingerprint, prompt });
  return prompt;
}

export async function callAI(
  config: BoltTableAIConfig,
  systemPrompt: string,
  userQuery: string,
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }> = [],
): Promise<string> {
  const { provider, apiKey, model, baseUrl, maxTokens, temperature } = config;

  if (provider === "openai" || provider === "custom") {
    const url = baseUrl
      ? `${baseUrl.replace(/\/$/, "")}/chat/completions`
      : "https://api.openai.com/v1/chat/completions";

    const messages = [
      { role: "system", content: systemPrompt },
      ...conversationHistory,
      { role: "user", content: userQuery },
    ];

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model ?? "gpt-4o-mini",
        messages,
        max_tokens: maxTokens ?? 1024,
        temperature: temperature ?? 0.1,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`AI request failed (${res.status}): ${body}`);
    }

    const json = await res.json();
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (provider === "anthropic") {
    const url = baseUrl
      ? `${baseUrl.replace(/\/$/, "")}/messages`
      : "https://api.anthropic.com/v1/messages";

    const useDefaultModel = model == null;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
        // Retry on a fallback model if the default model declines the request.
        ...(useDefaultModel ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : null),
      },
      body: JSON.stringify({
        model: model ?? "claude-opus-5-5",
        system: systemPrompt,
        messages: [...conversationHistory, { role: "user", content: userQuery }],
        // Current models always think; leave room for reasoning plus the JSON answer.
        max_tokens: maxTokens ?? 16000,
        // Current Claude models reject sampling parameters: only send one together with an explicitly chosen model.
        ...(temperature != null && !useDefaultModel ? { temperature } : null),
        ...(useDefaultModel ? { fallbacks: "default" } : null),
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`AI request failed (${res.status}): ${body}`);
    }

    const json = await res.json();
    if (json.stop_reason === "refusal") {
      throw new Error("The AI declined this request.");
    }
    const textBlock = json.content?.find(
      (b: { type: string }) => b.type === "text",
    );
    return textBlock?.text ?? "";
  }

  throw new Error(`Unsupported AI provider: ${provider}`);
}

export function parseAIResponse(raw: string): AIResponse {
  let text = raw.trim();

  // Strip markdown code fences if present
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) text = fenceMatch[1].trim();

  // Try to find JSON object boundaries
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    text = text.slice(start, end + 1);
  }

  const parsed = JSON.parse(text);

  if (!parsed.operations || !Array.isArray(parsed.operations)) {
    throw new Error("Invalid AI response: missing operations array");
  }

  return {
    operations: sanitizeOperations(parsed.operations),
    message: typeof parsed.message === "string" ? parsed.message : "",
  };
}

// ─── Sanitizing model output ────────────────────────────────────────────────

const OPERATION_TYPES = new Set([
  "filter",
  "sort",
  "rowStyle",
  "cellStyle",
  "hideColumns",
  "showColumns",
  "resizeColumn",
  "reorderColumns",
  "pinColumn",
  "setPage",
]);

/** CSS properties the AI may set. Anything else (positioning, content, URLs…) is dropped. */
const ALLOWED_STYLE_PROPS = new Set([
  "color",
  "backgroundColor",
  "background",
  "fontWeight",
  "fontStyle",
  "textDecoration",
  "opacity",
  "borderLeft",
  "borderRight",
  "borderTop",
  "borderBottom",
  "border",
  "borderColor",
  "outline",
]);
// Backslashes (CSS escapes such as `u\72l(`), quotes, `//` and structural characters are never needed for colors/borders.
const UNSAFE_STYLE_VALUE = /[\\"'`<>{};@]|\/\/|javascript:|expression/i;
/** CSS functions an AI style may use. Anything else (`url()`, `image-set()`, `paint()`, …) could load resources. */
const ALLOWED_STYLE_FUNCTIONS = new Set([
  "rgb",
  "rgba",
  "hsl",
  "hsla",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "color",
  "color-mix",
  "linear-gradient",
  "repeating-linear-gradient",
  "radial-gradient",
  "var",
  "calc",
]);

function usesOnlySafeFunctions(value: string): boolean {
  const fn = /([a-z-]*)\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = fn.exec(value))) {
    if (!ALLOWED_STYLE_FUNCTIONS.has(m[1].toLowerCase())) return false;
  }
  return true;
}

/** Keeps only allow-listed, resource-free style declarations from model output. */
export function sanitizeStyle(style: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!style || typeof style !== "object") return out;
  for (const [prop, value] of Object.entries(style as Record<string, unknown>)) {
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
    if (typeof value !== "string" && typeof value !== "number") continue;
    const str = String(value);
    if (str.length > 120 || UNSAFE_STYLE_VALUE.test(str) || !usesOnlySafeFunctions(str)) continue;
    out[prop] = str;
  }
  return out;
}

const asConditions = (c: unknown): AICondition[] =>
  Array.isArray(c)
    ? c.filter(
        (x): x is AICondition =>
          !!x && typeof x === "object" && typeof (x as AICondition).column === "string" && typeof (x as AICondition).op === "string",
      )
    : [];

/** Drops malformed operations so a bad model response can't crash the table. */
export function sanitizeOperations(ops: unknown[]): AIOperation[] {
  const out: AIOperation[] = [];
  for (const raw of ops) {
    if (!raw || typeof raw !== "object") continue;
    const op = raw as Record<string, unknown>;
    if (!OPERATION_TYPES.has(op.type as string)) continue;
    switch (op.type) {
      case "filter":
        out.push({ type: "filter", conditions: asConditions(op.conditions), logic: op.logic === "or" ? "or" : "and" });
        break;
      case "rowStyle":
        out.push({ type: "rowStyle", conditions: asConditions(op.conditions), logic: op.logic === "or" ? "or" : "and", style: sanitizeStyle(op.style) });
        break;
      case "cellStyle":
        if (typeof op.column !== "string") break;
        out.push({ type: "cellStyle", column: op.column, conditions: asConditions(op.conditions), logic: op.logic === "or" ? "or" : "and", style: sanitizeStyle(op.style) });
        break;
      case "sort":
        if (typeof op.column !== "string") break;
        out.push({ type: "sort", column: op.column, direction: op.direction === "desc" ? "desc" : "asc" });
        break;
      case "hideColumns":
      case "showColumns":
        if (!Array.isArray(op.columns)) break;
        out.push({ type: op.type, columns: op.columns.filter((c): c is string => typeof c === "string") });
        break;
      case "resizeColumn":
        if (typeof op.column !== "string" || !Number.isFinite(Number(op.width))) break;
        out.push({ type: "resizeColumn", column: op.column, width: Number(op.width) });
        break;
      case "reorderColumns":
        if (!Array.isArray(op.order)) break;
        out.push({ type: "reorderColumns", order: op.order.filter((c): c is string => typeof c === "string") });
        break;
      case "pinColumn":
        if (typeof op.column !== "string") break;
        out.push({ type: "pinColumn", column: op.column, pinned: op.pinned === "left" || op.pinned === "right" ? op.pinned : false });
        break;
      case "setPage":
        if (!Number.isFinite(Number(op.page))) break;
        out.push({ type: "setPage", page: Math.max(1, Math.floor(Number(op.page))) });
        break;
    }
  }
  return out;
}

const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i;
const DATE_LIKE = /^\d{4}-\d{2}-\d{2}|^\d{1,2}\/\d{1,2}\/\d{2,4}/;

function asNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isNaN(value) ? null : value;
  if (typeof value === "string" && NUMERIC.test(value)) return Number(value);
  return null;
}

function asTime(value: unknown): number | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === "string" && DATE_LIKE.test(value.trim())) {
    const t = Date.parse(value);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

/** Orders two values numerically or chronologically; null when they aren't comparable (empty, text). */
function compareOrdered(a: unknown, b: unknown): number | null {
  const na = asNumber(a);
  const nb = asNumber(b);
  if (na != null && nb != null) return na - nb;
  const ta = asTime(a);
  const tb = asTime(b);
  if (ta != null && tb != null) return ta - tb;
  return null;
}

/** Loose equality that also matches dates against date strings. */
function looselyEqual(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) return compareOrdered(a, b) === 0;
  // eslint-disable-next-line eqeqeq
  return a == b;
}

export function evaluateCondition(
  condition: AICondition,
  row: DataRecord,
): boolean {
  const rawVal = row[condition.column];
  const target = condition.value;
  const ordered = () => compareOrdered(rawVal, target);

  switch (condition.op) {
    case "eq":
      return looselyEqual(rawVal, target);
    case "neq":
      return !looselyEqual(rawVal, target);
    case "gt": {
      const c = ordered();
      return c != null && c > 0;
    }
    case "gte": {
      const c = ordered();
      return c != null && c >= 0;
    }
    case "lt": {
      const c = ordered();
      return c != null && c < 0;
    }
    case "lte": {
      const c = ordered();
      return c != null && c <= 0;
    }
    case "contains":
      return String(rawVal ?? "")
        .toLowerCase()
        .includes(String(target).toLowerCase());
    case "notContains":
      return !String(rawVal ?? "")
        .toLowerCase()
        .includes(String(target).toLowerCase());
    case "startsWith":
      return String(rawVal ?? "")
        .toLowerCase()
        .startsWith(String(target).toLowerCase());
    case "endsWith":
      return String(rawVal ?? "")
        .toLowerCase()
        .endsWith(String(target).toLowerCase());
    case "in":
      return Array.isArray(target) ? target.some((t) => looselyEqual(rawVal, t)) : looselyEqual(rawVal, target);
    case "notIn":
      return Array.isArray(target) ? !target.some((t) => looselyEqual(rawVal, t)) : !looselyEqual(rawVal, target);
    default:
      return true;
  }
}

function matchesConditions(
  conditions: AICondition[],
  logic: "and" | "or" | undefined,
  row: DataRecord,
): boolean {
  if (!conditions || conditions.length === 0) return true;
  if (logic === "or") {
    return conditions.some((c) => evaluateCondition(c, row));
  }
  return conditions.every((c) => evaluateCondition(c, row));
}

export function applyAIFilter<T extends DataRecord>(
  data: T[],
  op: AIFilterOperation,
): T[] {
  return data.filter((row) => matchesConditions(op.conditions, op.logic, row));
}

export function getAIRowStyle(
  row: DataRecord,
  ops: AIStyleOperation[],
): React.CSSProperties | undefined {
  let merged: React.CSSProperties | undefined;
  for (const op of ops) {
    if (matchesConditions(op.conditions, op.logic, row)) {
      if (!merged) merged = {};
      Object.assign(merged, op.style);
    }
  }
  return merged;
}

export function getAICellStyle(
  row: DataRecord,
  columnKey: string,
  ops: AICellStyleOperation[],
): React.CSSProperties | undefined {
  let merged: React.CSSProperties | undefined;
  for (const op of ops) {
    if (op.column === columnKey && matchesConditions(op.conditions, op.logic, row)) {
      if (!merged) merged = {};
      Object.assign(merged, op.style);
    }
  }
  return merged;
}

export interface AIOperationsResult<T extends DataRecord> {
  filteredData: T[];
  sortOp: AISortOperation | null;
  styleOps: AIStyleOperation[];
  cellStyleOps: AICellStyleOperation[];
  hideColumns: string[];
  showColumns: string[];
  resizeOps: AIResizeColumnOperation[];
  reorderOp: AIReorderColumnsOperation | null;
  pinOps: AIPinColumnOperation[];
  setPageOp: AISetPageOperation | null;
}

export function applyAIOperations<T extends DataRecord>(
  data: T[],
  operations: AIOperation[],
): AIOperationsResult<T> {
  let filteredData = data;
  let sortOp: AISortOperation | null = null;
  const styleOps: AIStyleOperation[] = [];
  const cellStyleOps: AICellStyleOperation[] = [];
  const hideColumns: string[] = [];
  const showColumns: string[] = [];
  const resizeOps: AIResizeColumnOperation[] = [];
  let reorderOp: AIReorderColumnsOperation | null = null;
  const pinOps: AIPinColumnOperation[] = [];
  let setPageOp: AISetPageOperation | null = null;

  for (const op of sanitizeOperations(operations)) {
    switch (op.type) {
      case "filter":
        filteredData = applyAIFilter(filteredData, op);
        break;
      case "sort":
        sortOp = op;
        break;
      case "rowStyle":
        styleOps.push(op);
        break;
      case "cellStyle":
        cellStyleOps.push(op);
        break;
      case "hideColumns":
        hideColumns.push(...op.columns);
        break;
      case "showColumns":
        showColumns.push(...op.columns);
        break;
      case "resizeColumn":
        resizeOps.push(op);
        break;
      case "reorderColumns":
        reorderOp = op;
        break;
      case "pinColumn":
        pinOps.push(op);
        break;
      case "setPage":
        setPageOp = op;
        break;
    }
  }

  return { filteredData, sortOp, styleOps, cellStyleOps, hideColumns, showColumns, resizeOps, reorderOp, pinOps, setPageOp };
}
