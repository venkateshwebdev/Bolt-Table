"use client";

import React from "react";

interface IconProps {
  style?: React.CSSProperties;
  className?: string;
}

const svgBase: React.SVGAttributes<SVGSVGElement> = {
  xmlns: "http://www.w3.org/2000/svg",
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: "false",
};

export const GripVerticalIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <circle cx="9" cy="12" r="1" />
    <circle cx="9" cy="5" r="1" />
    <circle cx="9" cy="19" r="1" />
    <circle cx="15" cy="12" r="1" />
    <circle cx="15" cy="5" r="1" />
    <circle cx="15" cy="19" r="1" />
  </svg>
);

export const ChevronDownIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const ChevronLeftIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

export const ChevronRightIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);

export const ChevronsLeftIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m11 17-5-5 5-5" />
    <path d="m18 17-5-5 5-5" />
  </svg>
);

export const ChevronsRightIcon: React.FC<IconProps> = ({
  style,
  className,
}) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m6 17 5-5-5-5" />
    <path d="m13 17 5-5-5-5" />
  </svg>
);

/** Ascending: arrow down beside "A over Z" (reads A → Z). */
export const ArrowUpAZIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m3 16 4 4 4-4" />
    <path d="M7 20V4" />
    <path d="M20 8h-5" />
    <path d="M15 10V6.5a2.5 2.5 0 0 1 5 0V10" />
    <path d="M15 14h5l-5 6h5" />
  </svg>
);

/** Descending: arrow down beside "Z over A" (reads Z → A). */
export const ArrowDownAZIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m3 16 4 4 4-4" />
    <path d="M7 4v16" />
    <path d="M15 4h5l-5 6h5" />
    <path d="M15 20v-3.5a2.5 2.5 0 0 1 5 0V20" />
    <path d="M20 18h-5" />
  </svg>
);

export const FilterIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
  </svg>
);

export const FilterXIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="M13.013 3H2l8 9.46V19l4 2v-8.54l.9-1.055" />
    <path d="m22 3-5 5" />
    <path d="m17 3 5 5" />
  </svg>
);

export const PinIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <line x1="12" x2="12" y1="17" y2="22" />
    <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
  </svg>
);

export const PinOffIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <line x1="2" x2="22" y1="2" y2="22" />
    <line x1="12" x2="12" y1="17" y2="22" />
    <path d="M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4" />
  </svg>
);

export const CopyIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </svg>
);

export const PencilIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    <path d="m15 5 4 4" />
  </svg>
);

export const EyeOffIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
    <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
    <line x1="2" x2="22" y1="2" y2="22" />
  </svg>
);

export const SearchIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </svg>
);

export const ColumnsIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
    <line x1="12" x2="12" y1="3" y2="21" />
  </svg>
);

export const XIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

export const SparklesIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
    <path d="M5 3v4" />
    <path d="M19 17v4" />
    <path d="M3 5h4" />
    <path d="M17 19h4" />
  </svg>
);

export const SendIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="m22 2-7 20-4-9-9-4Z" />
    <path d="M22 2 11 13" />
  </svg>
);

export const LoaderIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
);

export const MaximizeIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" x2="14" y1="3" y2="10" />
    <line x1="3" x2="10" y1="21" y2="14" />
  </svg>
);

export const MinimizeIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <polyline points="4 14 10 14 10 20" />
    <polyline points="20 10 14 10 14 4" />
    <line x1="14" x2="21" y1="10" y2="3" />
    <line x1="3" x2="10" y1="21" y2="14" />
  </svg>
);

export const BarChartIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="M2 20h.01" />
    <path d="M7 20v-4" />
    <path d="M12 20v-8" />
    <path d="M17 20V8" />
    <path d="M22 4v16" />
  </svg>
);

export const ChartColumnIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <line x1="18" x2="18" y1="20" y2="10" />
    <line x1="12" x2="12" y1="20" y2="4" />
    <line x1="6" x2="6" y1="20" y2="14" />
  </svg>
);

export const SaveIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ style, className }) => (
  <svg {...svgBase} style={style} className={className}>
    <path d="M5 12h14" />
    <path d="M12 5v14" />
  </svg>
);

/** Customizable icon overrides for BoltTable. */
export interface BoltTableIcons {
  gripVertical?: React.ReactNode;
  sortAsc?: React.ReactNode;
  sortDesc?: React.ReactNode;
  filter?: React.ReactNode;
  filterClear?: React.ReactNode;
  pin?: React.ReactNode;
  pinOff?: React.ReactNode;
  eyeOff?: React.ReactNode;
  chevronDown?: React.ReactNode;
  chevronLeft?: React.ReactNode;
  chevronRight?: React.ReactNode;
  chevronsLeft?: React.ReactNode;
  chevronsRight?: React.ReactNode;
  copy?: React.ReactNode;
  edit?: React.ReactNode;
  search?: React.ReactNode;
  columns?: React.ReactNode;
  close?: React.ReactNode;
  sparkles?: React.ReactNode;
  send?: React.ReactNode;
  loader?: React.ReactNode;
  /** @deprecated Not rendered anywhere; kept for type compatibility. */
  maximize?: React.ReactNode;
  /** @deprecated Not rendered anywhere; kept for type compatibility. */
  minimize?: React.ReactNode;
}
