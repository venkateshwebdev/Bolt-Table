import type { CSSProperties } from "react";

/**
 * Every color BoltTable paints with. Each token maps to a CSS custom property
 * (`accent` → `--bt-accent`, `rowHoverBg` → `--bt-row-hover-bg`, …).
 *
 * Derived tokens default to expressions of other tokens, so setting only
 * `accent` (or `accentColor`) restyles selection, sort icons, checkboxes,
 * resize lines, etc. Any token you set explicitly wins over its derived value.
 */
export interface BoltTableTheme {
  /** Primary interactive color. */
  accent: string;
  /** Text/icon color drawn on top of `accent` (checkmarks, primary buttons). */
  accentContrast: string;
  /** Table background. Opaque surfaces (header, pinned columns) are derived from it. */
  background: string;
  text: string;
  textMuted: string;
  /** Grid lines, separators and control borders. */
  border: string;
  danger: string;
  focusRing: string;

  headerBg: string;
  headerText: string;
  sortIcon: string;
  filterIcon: string;

  rowHoverBg: string;
  rowSelectedBg: string;
  rowSelectedHoverBg: string;
  /** Background of pinned (sticky) columns. Must be opaque so scrolled cells don't show through. */
  pinnedColumnBg: string;
  /** Background of pinned (sticky) rows. Must be opaque. */
  pinnedRowBg: string;
  groupHeaderBg: string;
  expandedRowBg: string;

  checkboxBorder: string;
  checkboxCheckedBg: string;
  checkboxCheckmark: string;
  resizeLine: string;
  dragIndicator: string;

  menuBg: string;
  menuText: string;
  menuHoverBg: string;
  menuBorder: string;
  menuShadow: string;
  inputBg: string;

  footerBg: string;
  paginationActive: string;
  scrollbarThumb: string;
  shimmer: string;

  /** Corner radius of controls. Popovers use twice this value. */
  radius: string;
}

export type BoltTableThemeOverrides = Partial<BoltTableTheme>;

const toKebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** `cssVarName("rowHoverBg")` → `"--bt-row-hover-bg"` */
export const cssVarName = (token: keyof BoltTableTheme) => `--bt-${toKebab(token)}`;

/** `v("accent")` → `"var(--bt-accent)"` — use inside inline styles. */
export const v = (token: keyof BoltTableTheme) => `var(${cssVarName(token)})`;

/** Opaque tint of the table background (equivalent to a translucent gray overlay). */
const surface = (percent: number) =>
  `color-mix(in srgb, ${v("background")}, rgb(128 128 128) ${percent}%)`;

const accentAlpha = (percent: number) =>
  `color-mix(in srgb, ${v("accent")} ${percent}%, transparent)`;

const SHARED: Omit<
  BoltTableTheme,
  "background" | "text" | "menuBg" | "menuText" | "menuShadow"
> = {
  accent: "#1890ff",
  accentContrast: "#ffffff",
  textMuted: "GrayText",
  border: "rgba(128, 128, 128, 0.2)",
  danger: "#ef4444",
  focusRing: accentAlpha(60),

  headerBg: surface(6),
  headerText: v("text"),
  sortIcon: v("accent"),
  filterIcon: v("accent"),

  rowHoverBg: "rgba(128, 128, 128, 0.1)",
  rowSelectedBg: accentAlpha(8),
  rowSelectedHoverBg: accentAlpha(14),
  pinnedColumnBg: surface(6),
  pinnedRowBg: v("background"),
  groupHeaderBg: `color-mix(in srgb, ${v("background")}, ${v("accent")} 4%)`,
  expandedRowBg: surface(4),

  checkboxBorder: "rgba(128, 128, 128, 0.45)",
  checkboxCheckedBg: v("accent"),
  checkboxCheckmark: v("accentContrast"),
  resizeLine: v("accent"),
  dragIndicator: v("accent"),

  menuHoverBg: "rgba(128, 128, 128, 0.15)",
  menuBorder: v("border"),
  inputBg: "transparent",

  footerBg: surface(6),
  paginationActive: v("accent"),
  scrollbarThumb: "rgba(128, 128, 128, 0.3)",
  shimmer: "rgba(100, 116, 139, 0.15)",

  radius: "4px",
};

export const lightTheme: BoltTableTheme = {
  ...SHARED,
  background: "#ffffff",
  text: "#1a1a2e",
  menuBg: "rgba(255, 255, 255, 0.95)",
  menuText: v("text"),
  menuShadow: "0 8px 24px rgba(0, 0, 0, 0.12)",
};

export const darkTheme: BoltTableTheme = {
  ...SHARED,
  background: "#0f0f0f",
  text: "#e0e0e0",
  menuBg: "rgba(28, 28, 30, 0.92)",
  menuText: v("text"),
  menuShadow: "0 8px 24px rgba(0, 0, 0, 0.5)",
};

/** Serializes a theme into `--bt-*: value;` declarations. */
export function themeToCss(theme: Partial<BoltTableTheme>): string {
  let css = "";
  for (const key of Object.keys(theme) as (keyof BoltTableTheme)[]) {
    const value = theme[key];
    if (value != null && value !== "") css += `${cssVarName(key)}:${value};`;
  }
  return css;
}

/** Converts overrides into an inline-style object of CSS custom properties. */
export function themeToStyle(theme: Partial<BoltTableTheme>): CSSProperties {
  const style: Record<string, string> = {};
  for (const key of Object.keys(theme) as (keyof BoltTableTheme)[]) {
    const value = theme[key];
    if (value != null && value !== "") style[cssVarName(key)] = value;
  }
  return style as CSSProperties;
}

/** Popover corner radius. */
export const POPOVER_RADIUS = `calc(${v("radius")} * 2)`;
