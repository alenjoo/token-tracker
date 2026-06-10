"use client";

import {
  Activity,
  ArrowLeft,
  BarChart3,
  Clock,
  DollarSign,
  Hash,
  Radio,
  RefreshCw,
  Trash2,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

// ── Types ──────────────────────────────────────────────────────────────────────

type CapturedCall = {
  id: string;
  timestamp: number;
  system: string;
  model: string;
  endpoint: string;
  inputTokens: number;
  cachedInputTokens?: number;
  outputTokens: number;
  reasoningOutputTokens?: number;
  totalTokens: number;
  latencyMs: number;
  estimatedCost: number;
  messageCount?: number;
  stepLabel?: string;
};

type SystemSummary = {
  system: string;
  totalInputTokens: number;
  totalCachedInputTokens: number;
  totalOutputTokens: number;
  totalReasoningOutputTokens: number;
  totalTokens: number;
  totalCost: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  callCount: number;
  tokenEfficiency: number;
  avgCostPerCall: number;
  latencyPerToken: number;
};

type StoreSummary = {
  systems: SystemSummary[];
  allCalls: CapturedCall[];
  totalCalls: number;
  grandTotalCost: number;
  grandTotalTokens: number;
};

// ── Source Color Palette ───────────────────────────────────────────────────────

const SOURCE_PALETTE: Record<
  string,
  { bg: string; border: string; text: string; bar: string; glow: string }
> = {
  ownpager: {
    bg: "rgba(99,102,241,0.12)",
    border: "rgba(99,102,241,0.35)",
    text: "#818cf8",
    bar: "#6366f1",
    glow: "rgba(99,102,241,0.25)",
  },
  openclaw: {
    bg: "rgba(34,197,94,0.12)",
    border: "rgba(34,197,94,0.35)",
    text: "#4ade80",
    bar: "#22c55e",
    glow: "rgba(34,197,94,0.25)",
  },
};

const FALLBACK_COLORS = [
  { bg: "rgba(234,179,8,0.12)", border: "rgba(234,179,8,0.35)", text: "#facc15", bar: "#eab308", glow: "rgba(234,179,8,0.25)" },
  { bg: "rgba(168,85,247,0.12)", border: "rgba(168,85,247,0.35)", text: "#c084fc", bar: "#a855f7", glow: "rgba(168,85,247,0.25)" },
  { bg: "rgba(251,113,133,0.12)", border: "rgba(251,113,133,0.35)", text: "#fb7185", bar: "#f43f5e", glow: "rgba(251,113,133,0.25)" },
];

function getSourceColor(name: string, fallbackIndex: number) {
  return (
    SOURCE_PALETTE[name.toLowerCase()] ??
    FALLBACK_COLORS[fallbackIndex % FALLBACK_COLORS.length]
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatCost(n: number, decimals = 4): string {
  if (n < 0.0001 && n > 0) return "<$0.0001";
  return `$${n.toFixed(decimals)}`;
}

function formatLatency(ms: number): string {
  if (ms >= 60_000) return `${(ms / 60_000).toFixed(1)}m`;
  if (ms >= 1_000) return `${(ms / 1_000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

function timeAgo(ts: number): string {
  const sec = Math.floor((Date.now() - ts) / 1000);
  if (sec < 5) return "just now";
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

function deltaPercent(a: number, b: number): string {
  if (a === 0 && b === 0) return "—";
  if (a === 0) return "+∞";
  const pct = ((b - a) / a) * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

// ── Grand Total Banner ─────────────────────────────────────────────────────────

function GrandTotalBanner({
  grandTotalCost,
  grandTotalTokens,
  totalCalls,
  systems,
}: {
  grandTotalCost: number;
  grandTotalTokens: number;
  totalCalls: number;
  systems: SystemSummary[];
}) {
  return (
    <div className="v-grand-banner">
      <div className="v-grand-main">
        <div className="v-grand-label">Total Cost Across All Systems</div>
        <div className="v-grand-cost">{formatCost(grandTotalCost, 6)}</div>
        <div className="v-grand-sub">
          {formatNumber(grandTotalTokens)} tokens · {totalCalls} calls ·{" "}
          {systems.length} source{systems.length !== 1 ? "s" : ""}
        </div>
      </div>
      <div className="v-grand-sources">
        {systems.map((s, i) => {
          const color = getSourceColor(s.system, i);
          const pct =
            grandTotalCost > 0 ? (s.totalCost / grandTotalCost) * 100 : 0;
          return (
            <div
              key={s.system}
              className="v-grand-source-pill"
              style={{ background: color.bg, border: `1px solid ${color.border}` }}
            >
              <span className="v-grand-source-dot" style={{ background: color.bar }} />
              <span style={{ color: color.text }}>{s.system}</span>
              <span className="v-grand-source-cost">{formatCost(s.totalCost)}</span>
              <span className="v-grand-source-pct">{pct.toFixed(1)}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Source Card ────────────────────────────────────────────────────────────────

function SourceCard({
  summary,
  colorIndex,
  totalCost,
}: {
  summary: SystemSummary;
  colorIndex: number;
  totalCost: number;
}) {
  const color = getSourceColor(summary.system, colorIndex);
  const costShare =
    totalCost > 0 ? (summary.totalCost / totalCost) * 100 : 0;

  return (
    <div
      className="v-source-card"
      style={{ borderColor: color.border, boxShadow: `0 0 24px ${color.glow}` }}
    >
      <div className="v-source-card-header">
        <span
          className="v-source-badge"
          style={{ background: color.bg, color: color.text, border: `1px solid ${color.border}` }}
        >
          {summary.system}
        </span>
        <span className="v-source-calls">{summary.callCount} calls</span>
      </div>

      <div className="v-source-cost">
        <span style={{ color: color.text }}>{formatCost(summary.totalCost)}</span>
        <span className="v-source-cost-pct">{costShare.toFixed(1)}% of total</span>
      </div>

      <div
        className="v-source-cost-bar-track"
      >
        <div
          className="v-source-cost-bar-fill"
          style={{
            width: `${Math.max(costShare, 2)}%`,
            background: `linear-gradient(90deg, ${color.bar}, ${color.bar}66)`,
          }}
        />
      </div>

      <div className="v-source-stats">
        <div className="v-source-stat">
          <span className="v-source-stat-label">Input</span>
          <span className="v-source-stat-value">{formatNumber(summary.totalInputTokens)}</span>
        </div>
        <div className="v-source-stat">
          <span className="v-source-stat-label">Cached</span>
          <span className="v-source-stat-value">{formatNumber(summary.totalCachedInputTokens)}</span>
        </div>
        <div className="v-source-stat">
          <span className="v-source-stat-label">Output</span>
          <span className="v-source-stat-value">{formatNumber(summary.totalOutputTokens)}</span>
        </div>
        <div className="v-source-stat">
          <span className="v-source-stat-label">Avg Latency</span>
          <span className="v-source-stat-value">{formatLatency(summary.avgLatencyMs)}</span>
        </div>
        <div className="v-source-stat">
          <span className="v-source-stat-label">$/call</span>
          <span className="v-source-stat-value">{formatCost(summary.avgCostPerCall)}</span>
        </div>
        <div className="v-source-stat">
          <span className="v-source-stat-label">Total Tokens</span>
          <span className="v-source-stat-value">{formatNumber(summary.totalTokens)}</span>
        </div>
      </div>
    </div>
  );
}

// ── Stat Card ──────────────────────────────────────────────────────────────────

function StatCard({
  icon,
  label,
  values,
  formatter,
  systemNames,
}: {
  icon: React.ReactNode;
  label: string;
  values: number[];
  formatter: (n: number) => string;
  systemNames: string[];
}) {
  const max = Math.max(...values, 1);

  return (
    <div className="v-stat-card">
      <div className="v-stat-header">
        {icon}
        <span>{label}</span>
      </div>
      <div className="v-stat-values">
        {values.map((val, i) => {
          const color = getSourceColor(systemNames[i] ?? "", i);
          const pct = (val / max) * 100;
          return (
            <div key={systemNames[i]} className="v-stat-row">
              <div className="v-stat-label" style={{ color: color.text }}>
                {systemNames[i]}
              </div>
              <div className="v-stat-bar-wrap">
                <div
                  className="v-stat-bar"
                  style={{
                    width: `${Math.max(pct, 2)}%`,
                    background: `linear-gradient(90deg, ${color.bar}cc, ${color.bar}44)`,
                  }}
                />
              </div>
              <div className="v-stat-number">{formatter(val)}</div>
            </div>
          );
        })}
      </div>
      {values.length === 2 && (
        <div className="v-stat-delta">
          <span className={values[1] <= values[0] ? "delta-good" : "delta-bad"}>
            {deltaPercent(values[0], values[1])}
          </span>
        </div>
      )}
    </div>
  );
}

// ── Live Feed Item ─────────────────────────────────────────────────────────────

function FeedItem({
  call,
  systemIndex,
}: {
  call: CapturedCall;
  systemIndex: number;
}) {
  const color = getSourceColor(call.system, systemIndex);

  return (
    <div className="v-feed-item" style={{ borderLeftColor: color.bar }}>
      <div className="v-feed-top">
        <span
          className="v-feed-badge"
          style={{ background: color.bg, color: color.text }}
        >
          {call.system}
        </span>
        <span className="v-feed-model">{call.model}</span>
        {call.endpoint && call.endpoint !== "unknown" && (
          <span className="v-feed-endpoint">{call.endpoint}</span>
        )}
        <span className="v-feed-time">{timeAgo(call.timestamp)}</span>
      </div>
      <div className="v-feed-stats">
        <span title="Input tokens">↓ {formatNumber(call.inputTokens)}</span>
        {(call.cachedInputTokens ?? 0) > 0 && (
          <span title="Cached input tokens">
            ↺ {formatNumber(call.cachedInputTokens ?? 0)}
          </span>
        )}
        <span title="Output tokens">↑ {formatNumber(call.outputTokens)}</span>
        {(call.reasoningOutputTokens ?? 0) > 0 && (
          <span title="Reasoning output tokens">
            ◇ {formatNumber(call.reasoningOutputTokens ?? 0)}
          </span>
        )}
        <span title="Latency">⏱ {formatLatency(call.latencyMs)}</span>
        <span title="Cost" style={{ color: color.text }}>
          {formatCost(call.estimatedCost)}
        </span>
      </div>
      {call.stepLabel && (
        <span className="v-feed-step">{call.stepLabel}</span>
      )}
    </div>
  );
}

// ── Breakdown Table ────────────────────────────────────────────────────────────

function ComparisonTable({
  calls,
  systemColorMap,
}: {
  calls: CapturedCall[];
  systemColorMap: Map<string, number>;
}) {
  if (calls.length === 0) return null;

  return (
    <div className="v-table-wrap">
      <table className="v-table">
        <thead>
          <tr>
            <th>Time</th>
            <th>Source</th>
            <th>Model</th>
            <th>Step</th>
            <th className="num">Input</th>
            <th className="num">Cached</th>
            <th className="num">Output</th>
            <th className="num">Reasoning</th>
            <th className="num">Total</th>
            <th className="num">Latency</th>
            <th className="num">Cost</th>
          </tr>
        </thead>
        <tbody>
          {[...calls].reverse().map((call) => {
            const sysIdx = systemColorMap.get(call.system) ?? 0;
            const color = getSourceColor(call.system, sysIdx);
            return (
              <tr key={call.id}>
                <td className="mono">{timeAgo(call.timestamp)}</td>
                <td>
                  <span
                    className="v-table-badge"
                    style={{ background: color.bg, color: color.text }}
                  >
                    {call.system}
                  </span>
                </td>
                <td className="mono">{call.model}</td>
                <td>{call.stepLabel ?? "—"}</td>
                <td className="num mono">{formatNumber(call.inputTokens)}</td>
                <td className="num mono">
                  {formatNumber(call.cachedInputTokens ?? 0)}
                </td>
                <td className="num mono">{formatNumber(call.outputTokens)}</td>
                <td className="num mono">
                  {formatNumber(call.reasoningOutputTokens ?? 0)}
                </td>
                <td className="num mono">{formatNumber(call.totalTokens)}</td>
                <td className="num mono">{formatLatency(call.latencyMs)}</td>
                <td className="num mono" style={{ color: color.text }}>
                  {formatCost(call.estimatedCost)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Efficiency Insights ────────────────────────────────────────────────────────

function EfficiencyInsights({ systems }: { systems: SystemSummary[] }) {
  if (systems.length < 2) return null;

  const [a, b] = systems;
  const tokenWinner = a.totalTokens <= b.totalTokens ? a : b;
  const costWinner = a.totalCost <= b.totalCost ? a : b;
  const speedWinner = a.avgLatencyMs <= b.avgLatencyMs ? a : b;
  const costSavings = Math.abs(a.totalCost - b.totalCost);

  return (
    <div className="v-insights">
      <h3>
        <Zap size={16} /> Efficiency Insights
      </h3>
      <div className="v-insights-grid">
        <div className="v-insight-item">
          <span className="v-insight-label">Most Token Efficient</span>
          <span className="v-insight-value highlight-good">{tokenWinner.system}</span>
          <span className="v-insight-detail">
            {formatNumber(tokenWinner.totalTokens)} total tokens
          </span>
        </div>
        <div className="v-insight-item">
          <span className="v-insight-label">Lowest Cost</span>
          <span className="v-insight-value highlight-good">{costWinner.system}</span>
          <span className="v-insight-detail">
            {formatCost(costWinner.totalCost)} total
          </span>
        </div>
        <div className="v-insight-item">
          <span className="v-insight-label">Fastest Avg Response</span>
          <span className="v-insight-value highlight-good">{speedWinner.system}</span>
          <span className="v-insight-detail">
            {formatLatency(speedWinner.avgLatencyMs)} avg
          </span>
        </div>
        <div className="v-insight-item">
          <span className="v-insight-label">Cost Delta</span>
          <span className="v-insight-value">{formatCost(costSavings)}</span>
          <span className="v-insight-detail">between systems</span>
        </div>
      </div>
    </div>
  );
}

// ── Empty State ────────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="v-empty">
      <div className="v-empty-icon">
        <Radio size={48} strokeWidth={1.5} />
      </div>
      <h2>Waiting for LLM calls…</h2>
      <p>
        Point your agent systems to this proxy and calls will appear here in real time.
      </p>
      <div className="v-empty-instructions">
        <div className="v-code-block">
          <span className="v-code-comment"># ownpager — set in ownpager/.env</span>
          <code>OPENAI_BASE_URL=http://localhost:3005/api/v1</code>
        </div>
        <div className="v-code-block">
          <span className="v-code-comment"># openclaw — sync run-logs via</span>
          <code>GET /api/sync/openclaw</code>
        </div>
        <div className="v-code-block">
          <span className="v-code-comment"># or push usage directly</span>
          <code>POST /api/ingest</code>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function VerifyPage() {
  const [summary, setSummary] = useState<StoreSummary | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/logs");
      const data: StoreSummary = await res.json();
      setSummary(data);
      setError(null);
    } catch {
      setError("Failed to fetch data");
    }
  }, []);

  const handleSyncOpenclaw = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await fetch("/api/sync/openclaw");
      const data = await res.json() as { synced: number; skipped: number; errors: string[] };
      setSyncResult(
        data.errors.length > 0
          ? `Errors: ${data.errors.join(", ")}`
          : `Synced ${data.synced} new entries (${data.skipped} skipped)`,
      );
      await fetchData();
    } catch {
      setSyncResult("Sync request failed");
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    fetchData();

    const es = new EventSource("/api/logs/stream");
    eventSourceRef.current = es;

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string) as { type: string };
        if (data.type === "new_call") {
          fetchData();
        }
      } catch {
        // ignore
      }
    };

    return () => {
      es.close();
      eventSourceRef.current = null;
    };
  }, [fetchData]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [summary?.totalCalls]);

  const handleClear = async () => {
    await fetch("/api/logs", { method: "DELETE" });
    fetchData();
  };

  const systemColorMap = new Map<string, number>();
  summary?.systems.forEach((s, i) => systemColorMap.set(s.system, i));

  const systemNames = summary?.systems.map((s) => s.system) ?? [];
  const hasCalls = (summary?.totalCalls ?? 0) > 0;
  const grandTotalCost = summary?.grandTotalCost ?? 0;
  const grandTotalTokens = summary?.grandTotalTokens ?? 0;

  return (
    <main className="v-shell">
      {/* ── Top Nav ─────────────────────────────────────────────────────── */}
      <header className="v-nav">
        <div className="v-nav-left">
          <Link href="/" className="v-back">
            <ArrowLeft size={16} />
          </Link>
          <h1 className="v-brand">
            Token<span className="v-brand-dot">.</span>
            <span className="v-brand-sub">Cost Hub</span>
          </h1>
        </div>
        <div className="v-nav-right">
          <button
            type="button"
            className="v-sync-btn"
            onClick={handleSyncOpenclaw}
            disabled={syncing}
            title="Sync openclaw run-log data"
          >
            <RefreshCw size={14} className={syncing ? "spin" : ""} />
            {syncing ? "Syncing…" : "Sync openclaw"}
          </button>
          <div className={`v-connection ${connected ? "live" : "dead"}`}>
            <span className="v-dot" />
            {connected ? "Live" : "Disconnected"}
          </div>
          {hasCalls && (
            <button type="button" className="v-clear-btn" onClick={handleClear}>
              <Trash2 size={14} />
              Clear
            </button>
          )}
        </div>
      </header>

      {syncResult && (
        <div className="v-sync-result">{syncResult}</div>
      )}

      {/* ── Empty State ──────────────────────────────────────────────────── */}
      {!hasCalls && <EmptyState />}

      {/* ── Dashboard ────────────────────────────────────────────────────── */}
      {hasCalls && summary && (
        <>
          {/* Grand Total Banner */}
          <section className="v-banner-section">
            <GrandTotalBanner
              grandTotalCost={grandTotalCost}
              grandTotalTokens={grandTotalTokens}
              totalCalls={summary.totalCalls}
              systems={summary.systems}
            />
          </section>

          {/* Per-Source Cards */}
          <section className="v-source-cards-section">
            <div className="v-section-label">
              <Activity size={14} />
              Source Breakdown
            </div>
            <div className="v-source-cards-grid">
              {summary.systems.map((s, i) => (
                <SourceCard
                  key={s.system}
                  summary={s}
                  colorIndex={i}
                  totalCost={grandTotalCost}
                />
              ))}
            </div>
          </section>

          {/* Comparison Stats Grid */}
          <section className="v-stats-section">
            <div className="v-section-label">
              <BarChart3 size={14} />
              Comparison Overview
            </div>
            <div className="v-stats-grid">
              <StatCard
                icon={<Hash size={15} />}
                label="Total Calls"
                values={summary.systems.map((s) => s.callCount)}
                formatter={(n) => n.toString()}
                systemNames={systemNames}
              />
              <StatCard
                icon={<Activity size={15} />}
                label="Input Tokens"
                values={summary.systems.map((s) => s.totalInputTokens)}
                formatter={formatNumber}
                systemNames={systemNames}
              />
              <StatCard
                icon={<Activity size={15} />}
                label="Cached Tokens"
                values={summary.systems.map((s) => s.totalCachedInputTokens)}
                formatter={formatNumber}
                systemNames={systemNames}
              />
              <StatCard
                icon={<Activity size={15} />}
                label="Output Tokens"
                values={summary.systems.map((s) => s.totalOutputTokens)}
                formatter={formatNumber}
                systemNames={systemNames}
              />
              <StatCard
                icon={<Activity size={15} />}
                label="Reasoning Tokens"
                values={summary.systems.map((s) => s.totalReasoningOutputTokens)}
                formatter={formatNumber}
                systemNames={systemNames}
              />
              <StatCard
                icon={<Hash size={15} />}
                label="Total Tokens"
                values={summary.systems.map((s) => s.totalTokens)}
                formatter={formatNumber}
                systemNames={systemNames}
              />
              <StatCard
                icon={<DollarSign size={15} />}
                label="Estimated Cost"
                values={summary.systems.map((s) => s.totalCost)}
                formatter={formatCost}
                systemNames={systemNames}
              />
              <StatCard
                icon={<Clock size={15} />}
                label="Avg Latency"
                values={summary.systems.map((s) => s.avgLatencyMs)}
                formatter={formatLatency}
                systemNames={systemNames}
              />
            </div>
          </section>

          {/* Efficiency Insights */}
          <section className="v-insights-section">
            <EfficiencyInsights systems={summary.systems} />
          </section>

          {/* Live Feed */}
          <section className="v-feed-section">
            <div className="v-section-label">
              <Radio size={14} />
              Live Feed
              <span className="v-feed-count">{summary.totalCalls} calls</span>
            </div>
            <div className="v-feed-list">
              {summary.allCalls.map((call) => (
                <FeedItem
                  key={call.id}
                  call={call}
                  systemIndex={systemColorMap.get(call.system) ?? 0}
                />
              ))}
              <div ref={feedEndRef} />
            </div>
          </section>

          {/* Breakdown Table */}
          <section className="v-table-section">
            <div className="v-section-label">
              <BarChart3 size={14} />
              Per-Call Breakdown
            </div>
            <ComparisonTable
              calls={summary.allCalls}
              systemColorMap={systemColorMap}
            />
          </section>
        </>
      )}

      {error && <div className="v-error">{error}</div>}
    </main>
  );
}
