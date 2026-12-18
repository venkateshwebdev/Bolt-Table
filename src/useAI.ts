"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  applyAIOperations,
  buildSystemPrompt,
  callAI,
  parseAIResponse,
  sanitizeOperations,
} from "./ai";
import { useLatest } from "./hooks";
import type { BoltTableLocale } from "./locale";
import type {
  AICellStyleOperation,
  AIOperation,
  AIResponse,
  AIStyleOperation,
  BoltTableAIConfig,
  ColumnType,
  DataRecord,
} from "./types";
import { warnOnce } from "./utils";

export interface SavedAIFilter {
  label: string;
  operations: AIOperation[];
  query: string;
}

/** Drops malformed entries (e.g. hand-edited or from an older version) so they can't crash the toolbar. */
function readSavedFilters(storageKey: string): SavedAIFilter[] {
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((f): f is Record<string, unknown> => !!f && typeof f === "object" && Array.isArray((f as SavedAIFilter).operations))
      .map((f) => ({
        label: typeof f.label === "string" ? f.label : String(f.query ?? ""),
        query: typeof f.query === "string" ? f.query : "",
        operations: sanitizeOperations(f.operations as unknown[]),
      }));
  } catch {
    return [];
  }
}

interface UseAIOptions<T extends DataRecord> {
  enabled: boolean;
  aiConfig?: BoltTableAIConfig;
  onAIQuery?: (query: string, context: { data: T[]; columns: ColumnType<T>[] }) => Promise<AIResponse>;
  onAIResponse?: (response: AIResponse) => void;
  onAIInsights?: (data: T[], columns: ColumnType<T>[]) => Promise<string>;
  onAIChart?: (data: T[], columns: ColumnType<T>[]) => Promise<React.ReactNode>;
  data: T[];
  columns: ColumnType<T>[];
  /** Row key resolver shared with the table, so AI filters match the exact same rows. */
  getRowKey: (record: T, dataIndex: number) => string;
  storageKey: string;
  locale: BoltTableLocale;
  actions: {
    setHidden: (key: string, hidden: boolean) => void;
    setWidth: (key: string, width: number) => void;
    setOrder: (order: string[]) => void;
    setPinned: (key: string, pinned: "left" | "right" | false) => void;
    setPage: (page: number) => void;
    /** Applies an AI sort through the table's sort state, or (null) undoes a previous AI sort. */
    setSort: (sort: { column: string; direction: "asc" | "desc" } | null) => void;
    /** Called when an AI filter changes the visible row set. */
    onRowsFiltered: () => void;
  };
}

export function useAI<T extends DataRecord>(opts: UseAIOptions<T>) {
  const latest = useLatest(opts);
  const { enabled, aiConfig, onAIQuery, onAIInsights, onAIChart, storageKey } = opts;

  useEffect(() => {
    if (enabled && aiConfig && !onAIQuery) {
      warnOnce(
        "aiConfig",
        "`aiConfig` sends your API key from the browser, where every visitor can read it. Use `onAIQuery` to call the AI provider from your server instead.",
      );
    }
  }, [enabled, aiConfig, onAIQuery]);

  const [barOpen, setBarOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<(AIResponse & { query: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [insights, setInsights] = useState<string | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [chart, setChart] = useState<React.ReactNode | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [styleOps, setStyleOps] = useState<AIStyleOperation[]>([]);
  const [cellStyleOps, setCellStyleOps] = useState<AICellStyleOperation[]>([]);
  const [filterKeys, setFilterKeys] = useState<Set<string> | null>(null);
  const filterKeysRef = useLatest(filterKeys);
  const [savedFilters, setSavedFilters] = useState<SavedAIFilter[]>([]);
  const [justSaved, setJustSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped whenever a pending request becomes irrelevant (new request, clear, close, unmount).
  const queryToken = useRef(0);
  const insightsToken = useRef(0);
  const chartToken = useRef(0);
  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
      queryToken.current++;
      insightsToken.current++;
      chartToken.current++;
    },
    [],
  );

  // Read saved filters after mount (localStorage is unavailable during SSR).
  useEffect(() => {
    if (!enabled) return;
    setSavedFilters(readSavedFilters(storageKey));
  }, [enabled, storageKey]);

  const persist = (next: SavedAIFilter[]) => {
    setSavedFilters(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };

  /** Applies operations to table state. Shared by live queries and saved filters. */
  const apply = useCallback(
    (operations: AIOperation[]) => {
      const { data, getRowKey, actions } = latest.current;
      const ops = sanitizeOperations(operations);
      const r = applyAIOperations(data as DataRecord[], ops);
      setStyleOps(r.styleOps);
      setCellStyleOps(r.cellStyleOps);

      if (ops.some((op) => op.type === "filter")) {
        const kept = new Set(r.filteredData);
        const keys = new Set<string>();
        data.forEach((row, i) => {
          if (kept.has(row)) keys.add(getRowKey(row, i));
        });
        setFilterKeys(keys);
        actions.onRowsFiltered();
      } else if (filterKeysRef.current) {
        setFilterKeys(null);
        actions.onRowsFiltered();
      }
      actions.setSort(r.sortOp ? { column: r.sortOp.column, direction: r.sortOp.direction } : null);

      for (const key of r.hideColumns) actions.setHidden(key, true);
      for (const key of r.showColumns) actions.setHidden(key, false);
      for (const op of r.resizeOps) actions.setWidth(op.column, Math.max(40, Math.min(800, op.width)));
      if (r.reorderOp) actions.setOrder(r.reorderOp.order);
      for (const op of r.pinOps) actions.setPinned(op.column, op.pinned);
      if (r.setPageOp) actions.setPage(r.setPageOp.page);
    },
    [latest, filterKeysRef],
  );

  const submit = useCallback(async () => {
    const { onAIQuery: handler, aiConfig: config, data, columns, onAIResponse, locale } = latest.current;
    const q = query.trim();
    if (!q || loading) return;
    const token = ++queryToken.current;
    setLoading(true);
    setError(null);
    try {
      let response: AIResponse;
      let raw: string | null = null;
      if (handler) {
        response = await handler(q, { data, columns });
      } else if (config) {
        raw = await callAI(config, buildSystemPrompt(columns, data), q, history);
        response = parseAIResponse(raw);
      } else {
        throw new Error(locale.aiNotConfigured);
      }
      if (token !== queryToken.current) return;
      if (!response || !Array.isArray(response.operations)) throw new Error(locale.aiFailed);
      if (raw != null) {
        const reply = raw;
        setHistory((prev) => [...prev, { role: "user", content: q }, { role: "assistant", content: reply }]);
      }
      apply(response.operations);
      setResult({ ...response, message: response.message || locale.aiApplied, query: q });
      onAIResponse?.(response);
    } catch (err) {
      if (token !== queryToken.current) return;
      setError(err instanceof Error && err.message ? err.message : latest.current.locale.aiFailed);
    } finally {
      if (token === queryToken.current) setLoading(false);
    }
  }, [apply, history, latest, loading, query]);

  const clear = useCallback(() => {
    queryToken.current++;
    setLoading(false);
    setResult(null);
    setError(null);
    setStyleOps([]);
    setCellStyleOps([]);
    const { actions } = latest.current;
    if (filterKeysRef.current) actions.onRowsFiltered();
    setFilterKeys(null);
    actions.setSort(null);
    setQuery("");
    setHistory([]);
  }, [latest, filterKeysRef]);

  const closeBar = useCallback(() => {
    setBarOpen(false);
    clear();
  }, [clear]);

  const saveCurrent = useCallback(() => {
    if (!result) return;
    persist([...savedFilters, { label: result.query || result.message, operations: result.operations, query: result.query }]);
    setJustSaved(true);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setJustSaved(false), 1500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, savedFilters]);

  const removeSaved = useCallback(
    (index: number) => persist(savedFilters.filter((_, i) => i !== index)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedFilters],
  );

  const applySaved = useCallback(
    (filter: SavedAIFilter) => {
      queryToken.current++;
      setLoading(false);
      setError(null);
      apply(filter.operations);
      setQuery(filter.query);
      setResult({
        operations: filter.operations,
        message: latest.current.locale.aiAppliedSaved(filter.label),
        query: filter.query,
      });
    },
    [apply, latest],
  );

  const runInsights = useCallback(async () => {
    const { onAIInsights: handler, aiConfig: config, data, columns, locale } = latest.current;
    const token = ++insightsToken.current;
    setInsightsLoading(true);
    setInsights(null);
    try {
      let text: string;
      if (handler) {
        text = await handler(data, columns);
      } else if (config) {
        const sys = `You are a data analyst. Analyze the provided dataset and give concise insights: trends, outliers, summary statistics, and notable patterns. Reply in plain text, not JSON.

Columns: ${columns.map((c) => `${c.key}${c.dataIndex ? ` (${c.dataIndex})` : ""}`).join(", ")}

Sample data (first 20 rows):
${JSON.stringify(data.slice(0, 20), null, 2)}

Total rows: ${data.length}`;
        text = await callAI(config, sys, "Analyze this data and provide key insights.");
      } else {
        text = locale.aiNotConfigured;
      }
      if (token === insightsToken.current) setInsights(text);
    } catch (err) {
      if (token === insightsToken.current) {
        setInsights(`${locale.aiInsightsFailed}${err instanceof Error && err.message ? `: ${err.message}` : ""}`);
      }
    } finally {
      if (token === insightsToken.current) setInsightsLoading(false);
    }
  }, [latest]);

  const runChart = useCallback(async () => {
    const { onAIChart: handler, data, columns, locale } = latest.current;
    if (!handler) return;
    const token = ++chartToken.current;
    setChartLoading(true);
    setChart(null);
    try {
      const node = await handler(data, columns);
      if (token === chartToken.current) setChart(node);
    } catch (err) {
      if (token === chartToken.current) setError(err instanceof Error && err.message ? err.message : locale.aiChartFailed);
    } finally {
      if (token === chartToken.current) setChartLoading(false);
    }
  }, [latest]);

  const closeInsights = useCallback(() => {
    insightsToken.current++;
    setInsightsLoading(false);
    setInsights(null);
  }, []);
  const closeChart = useCallback(() => {
    chartToken.current++;
    setChartLoading(false);
    setChart(null);
  }, []);

  return useMemo(
    () => ({
      canInsights: !!(onAIInsights || aiConfig),
      canChart: !!onAIChart,
      barOpen,
      setBarOpen,
      query,
      setQuery,
      loading,
      result,
      error,
      setError,
      insights,
      closeInsights,
      insightsLoading,
      chart,
      closeChart,
      chartLoading,
      styleOps,
      cellStyleOps,
      filterKeys,
      savedFilters,
      justSaved,
      submit,
      clear,
      closeBar,
      saveCurrent,
      removeSaved,
      applySaved,
      runInsights,
      runChart,
    }),
    [
      onAIInsights,
      aiConfig,
      onAIChart,
      barOpen,
      query,
      loading,
      result,
      error,
      insights,
      closeInsights,
      insightsLoading,
      chart,
      closeChart,
      chartLoading,
      styleOps,
      cellStyleOps,
      filterKeys,
      savedFilters,
      justSaved,
      submit,
      clear,
      closeBar,
      saveCurrent,
      removeSaved,
      applySaved,
      runInsights,
      runChart,
    ],
  );
}

export type AIState = ReturnType<typeof useAI>;
