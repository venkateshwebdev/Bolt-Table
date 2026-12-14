"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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
  const [result, setResult] = useState<AIResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [insights, setInsights] = useState<string | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [chart, setChart] = useState<React.ReactNode | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [styleOps, setStyleOps] = useState<AIStyleOperation[]>([]);
  const [cellStyleOps, setCellStyleOps] = useState<AICellStyleOperation[]>([]);
  const [filterKeys, setFilterKeys] = useState<Set<string> | null>(null);
  const [sort, setSort] = useState<{ column: string; direction: "asc" | "desc" } | null>(null);
  const [savedFilters, setSavedFilters] = useState<SavedAIFilter[]>([]);
  const [justSaved, setJustSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
  }, []);

  // Read saved filters after mount (localStorage is unavailable during SSR).
  useEffect(() => {
    if (!enabled) return;
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setSavedFilters(Array.isArray(parsed) ? parsed : []);
    } catch {
      setSavedFilters([]);
    }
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
      } else {
        setFilterKeys(null);
      }
      setSort(r.sortOp ? { column: r.sortOp.column, direction: r.sortOp.direction } : null);

      for (const key of r.hideColumns) actions.setHidden(key, true);
      for (const key of r.showColumns) actions.setHidden(key, false);
      for (const op of r.resizeOps) actions.setWidth(op.column, Math.max(40, Math.min(800, op.width)));
      if (r.reorderOp) actions.setOrder(r.reorderOp.order);
      for (const op of r.pinOps) actions.setPinned(op.column, op.pinned);
      if (r.setPageOp) actions.setPage(r.setPageOp.page);
    },
    [latest],
  );

  const submit = useCallback(async () => {
    const { onAIQuery: handler, aiConfig: config, data, columns, onAIResponse } = latest.current;
    const q = query.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      let response: AIResponse;
      if (handler) {
        response = await handler(q, { data, columns });
      } else if (config) {
        const raw = await callAI(config, buildSystemPrompt(columns, data), q, history);
        response = parseAIResponse(raw);
        setHistory((prev) => [...prev, { role: "user", content: q }, { role: "assistant", content: raw }]);
      } else {
        throw new Error("AI mode requires either aiConfig or onAIQuery prop");
      }
      apply(response.operations);
      setResult(response);
      onAIResponse?.(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI query failed");
    } finally {
      setLoading(false);
    }
  }, [apply, history, latest, loading, query]);

  const clear = useCallback(() => {
    setResult(null);
    setError(null);
    setStyleOps([]);
    setCellStyleOps([]);
    if (filterKeys) latest.current.actions.onRowsFiltered();
    setFilterKeys(null);
    setSort(null);
    setQuery("");
    setHistory([]);
  }, [filterKeys, latest]);

  const closeBar = useCallback(() => {
    setBarOpen(false);
    clear();
  }, [clear]);

  const saveCurrent = useCallback(() => {
    if (!result) return;
    persist([...savedFilters, { label: query || result.message, operations: result.operations, query }]);
    setJustSaved(true);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setJustSaved(false), 1500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, query, savedFilters]);

  const removeSaved = useCallback(
    (index: number) => persist(savedFilters.filter((_, i) => i !== index)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedFilters],
  );

  const applySaved = useCallback(
    (filter: SavedAIFilter) => {
      apply(filter.operations);
      setResult({ operations: filter.operations, message: latest.current.locale.aiAppliedSaved(filter.label) });
    },
    [apply, latest],
  );

  const runInsights = useCallback(async () => {
    const { onAIInsights: handler, aiConfig: config, data, columns } = latest.current;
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
        text = "AI insights requires either aiConfig or onAIInsights prop.";
      }
      setInsights(text);
    } catch (err) {
      setInsights(`Error: ${err instanceof Error ? err.message : "Failed to generate insights"}`);
    } finally {
      setInsightsLoading(false);
    }
  }, [latest]);

  const runChart = useCallback(async () => {
    const { onAIChart: handler, data, columns } = latest.current;
    if (!handler) return;
    setChartLoading(true);
    setChart(null);
    try {
      setChart(await handler(data, columns));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chart generation failed");
    } finally {
      setChartLoading(false);
    }
  }, [latest]);

  return {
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
    setInsights,
    insightsLoading,
    chart,
    setChart,
    chartLoading,
    styleOps,
    cellStyleOps,
    filterKeys,
    sort,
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
  };
}

export type AIState = ReturnType<typeof useAI>;
