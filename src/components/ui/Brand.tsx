import type { Severity } from "../../types";

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M16 3.5 27 7.3v8.4c0 6.1-4.5 10.3-11 12.2C9.5 26 5 21.8 5 15.7V7.3L16 3.5Z"
        fill="none"
        stroke="var(--color-lime)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <path d="M16 3.5 27 7.3v8.4c0 6.1-4.5 10.3-11 12.2V3.5Z" fill="var(--color-lime)" opacity="0.92" />
      <path d="M11 15.4l3.3 3.4 6.1-6.6" fill="none" stroke="#0a0c07" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const TONE: Record<Severity, { dot: string; text: string; bg: string; border: string }> = {
  critical: {
    dot: "var(--color-critical)",
    text: "#ffb4a9",
    bg: "rgba(242,112,95,0.10)",
    border: "rgba(242,112,95,0.26)",
  },
  high: {
    dot: "var(--color-high)",
    text: "#f6c99a",
    bg: "rgba(240,160,75,0.10)",
    border: "rgba(240,160,75,0.24)",
  },
  medium: {
    dot: "var(--color-medium)",
    text: "#e3d9a4",
    bg: "rgba(217,195,92,0.09)",
    border: "rgba(217,195,92,0.22)",
  },
  low: {
    dot: "var(--color-low)",
    text: "#a8c8e6",
    bg: "rgba(111,163,216,0.10)",
    border: "rgba(111,163,216,0.24)",
  },
  info: {
    dot: "var(--color-info)",
    text: "#9aa29d",
    bg: "rgba(123,135,131,0.10)",
    border: "rgba(123,135,131,0.24)",
  },
};

export function SeverityPill({ severity, className = "" }: { severity: Severity; className?: string }) {
  const tone = TONE[severity];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-[3px] text-[11px] font-medium capitalize leading-none ${className}`}
      style={{ color: tone.text, background: tone.bg, borderColor: tone.border }}
    >
      <span className="size-[5px] rounded-full" style={{ background: tone.dot }} />
      {severity}
    </span>
  );
}

export function severityColor(severity: Severity) {
  return TONE[severity].dot;
}

export function StatusDot({ status }: { status: "complete" | "running" | "failed" }) {
  if (status === "running") {
    return (
      <span
        className="inline-block size-[6px] rounded-full"
        style={{ background: "var(--color-lime)", animation: "pulse-dot 1.8s ease-out infinite" }}
      />
    );
  }
  return (
    <span
      className="inline-block size-[6px] rounded-full"
      style={{ background: status === "complete" ? "#6fbf8f" : "var(--color-critical)", opacity: 0.9 }}
    />
  );
}
