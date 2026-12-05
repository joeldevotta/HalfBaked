import type { EngineMode } from "../../lib/api";

const MODE_META: Record<string, { label: string; tint: string; bg: string; border: string; title: string }> = {
  real: {
    label: "Real engines",
    tint: "#c9f75a",
    bg: "rgba(201,247,90,0.08)",
    border: "rgba(201,247,90,0.26)",
    title: "Semgrep and Gitleaks both ran on this archive.",
  },
  partial: {
    label: "Partial",
    tint: "#f0c66c",
    bg: "rgba(240,198,108,0.09)",
    border: "rgba(240,198,108,0.26)",
    title: "One engine was unavailable. The gap was covered by labelled heuristics.",
  },
  fallback: {
    label: "Heuristic fallback",
    tint: "#f0a04b",
    bg: "rgba(240,160,75,0.09)",
    border: "rgba(240,160,75,0.26)",
    title: "No engine was available. These results are pattern heuristics, not Semgrep/Gitleaks findings.",
  },
};

export function EngineBadge({ mode }: { mode: EngineMode | string }) {
  const meta = MODE_META[mode] ?? {
    label: "Unknown mode",
    tint: "#8b938e",
    bg: "rgba(139,147,142,0.08)",
    border: "rgba(139,147,142,0.24)",
    title: "Engine state was not recorded.",
  };
  return (
    <span
      title={meta.title}
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium"
      style={{ color: meta.tint, background: meta.bg, borderColor: meta.border }}
    >
      <span className="size-1 rounded-full" style={{ background: meta.tint }} />
      {meta.label}
    </span>
  );
}

export function ScanScore({ score }: { score: number }) {
  const tone =
    score >= 85 ? "var(--color-lime)" : score >= 65 ? "var(--color-medium)" : "var(--color-critical)";
  const grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 50 ? "D" : "F";
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-panel-2 px-3 py-1.5">
      <div className="text-right">
        <p className="micro leading-none">Score</p>
        <p className="num mt-1 text-[15px] leading-none" style={{ color: tone }}>
          {score}
          <span className="ml-1 text-[9px] text-fog-2">/100</span>
        </p>
      </div>
      <span
        className="grid size-7 place-items-center rounded-md border font-mono text-[12px] font-semibold"
        style={{ color: tone, borderColor: `${tone}44`, background: `${tone}12` }}
      >
        {grade}
      </span>
    </div>
  );
}
