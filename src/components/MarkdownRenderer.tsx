import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import type { ChartSpec } from '../types/openmanus';

function isSafeHref(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('/');
}

function renderInline(text: string): ReactNode[] {
  // Split inline code, bold, and markdown links safely without dangerouslySetInnerHTML
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-indigo-700 dark:text-cyan-300 font-mono text-[0.85em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    }
    const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      if (isSafeHref(href)) {
        return (
          <a
            key={idx}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:text-indigo-500"
          >
            {label}
          </a>
        );
      }
      return <span key={idx}>{label}</span>;
    }
    return <span key={idx}>{token}</span>;
  });
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="my-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 bg-slate-900/90 text-xs text-slate-400">
        <span className="font-mono">{lang || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded hover:bg-slate-800 text-slate-300 transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy code'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function ChartBlock({ chart }: { chart: ChartSpec }) {
  const maxVal = Math.max(1, ...chart.data.map((d) => Math.abs(d.value)));
  const totalVal = chart.data.reduce((sum, d) => sum + Math.max(0, d.value), 0) || 1;
  const palette = ['#6366F1', '#06B6D4', '#22C55E', '#F59E0B', '#EC4899', '#8B5CF6'];

  return (
    <div className="my-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-4 mb-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{chart.title}</h4>
        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
          {chart.type} · {chart.data.length} pts
        </span>
      </div>

      {chart.type === 'bar' && (
        <div className="space-y-2.5">
          {chart.data.map((d, idx) => (
            <div key={idx} className="grid grid-cols-[120px_1fr_64px] items-center gap-3 text-xs">
              <span className="truncate text-slate-600 dark:text-slate-300" title={d.label}>
                {d.label}
              </span>
              <div className="h-2.5 rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded transition-all"
                  style={{
                    width: `${Math.min(100, Math.max(2, (Math.abs(d.value) / maxVal) * 100))}%`,
                    backgroundColor: palette[idx % palette.length],
                  }}
                />
              </div>
              <span className="text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                {d.value.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}

      {chart.type === 'line' && chart.data.length > 0 && (
        <div className="w-full overflow-x-auto">
          <svg viewBox="0 0 460 150" className="w-full max-w-lg h-40">
            <line x1="30" y1="120" x2="440" y2="120" stroke="currentColor" strokeOpacity="0.15" />
            <line x1="30" y1="20" x2="30" y2="120" stroke="currentColor" strokeOpacity="0.15" />
            <polyline
              fill="none"
              stroke="#6366F1"
              strokeWidth="2.5"
              points={chart.data
                .map((d, idx) => {
                  const x = 35 + (idx / Math.max(1, chart.data.length - 1)) * 395;
                  const y = 115 - (Math.max(0, d.value) / maxVal) * 90;
                  return `${x},${y}`;
                })
                .join(' ')}
            />
            {chart.data.map((d, idx) => {
              const x = 35 + (idx / Math.max(1, chart.data.length - 1)) * 395;
              const y = 115 - (Math.max(0, d.value) / maxVal) * 90;
              return (
                <g key={idx}>
                  <circle cx={x} cy={y} r="3.5" fill="#06B6D4" />
                  <text x={x} y="136" textAnchor="middle" className="fill-slate-500 text-[9px]">
                    {d.label.slice(0, 8)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {chart.type === 'pie' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {chart.data.map((d, idx) => {
            const pct = ((Math.max(0, d.value) / totalVal) * 100).toFixed(1);
            return (
              <div key={idx} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800/70">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: palette[idx % palette.length] }}
                  />
                  <span className="truncate text-slate-700 dark:text-slate-300">{d.label}</span>
                </div>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                  {d.value.toLocaleString()} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MarkdownRenderer({ content }: { content: string }) {
  if (!content) return null;

  const segments: Array<{ kind: 'code'; lang: string; text: string } | { kind: 'md'; text: string }> = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'md', text: content.slice(lastIndex, match.index) });
    }
    segments.push({ kind: 'code', lang: match[1] || 'text', text: match[2].replace(/\n$/, '') });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < content.length) {
    segments.push({ kind: 'md', text: content.slice(lastIndex) });
  }

  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200 break-words">
      {segments.map((seg, sIdx) => {
        if (seg.kind === 'code') {
          return <CodeBlock key={sIdx} lang={seg.lang} code={seg.text} />;
        }

        const lines = seg.text.split(/\r?\n/);
        return (
          <div key={sIdx} className="space-y-1.5">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1" />;

              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lIdx} className="text-sm font-semibold text-slate-900 dark:text-white pt-1.5">
                    {renderInline(trimmed.slice(4))}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={lIdx} className="text-base font-semibold text-slate-900 dark:text-white pt-2">
                    {renderInline(trimmed.slice(3))}
                  </h3>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h2 key={lIdx} className="text-lg font-bold text-slate-900 dark:text-white pt-2">
                    {renderInline(trimmed.slice(2))}
                  </h2>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-1">
                    <span className="text-indigo-500 mt-1 text-xs" aria-hidden="true">
                      •
                    </span>
                    <span className="flex-1">{renderInline(trimmed.replace(/^[-*]\s+/, ''))}</span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const num = trimmed.match(/^(\d+)\.\s+(.*)$/);
                if (num) {
                  return (
                    <div key={lIdx} className="flex items-start gap-2 pl-1">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {num[1]}.
                      </span>
                      <span className="flex-1">{renderInline(num[2])}</span>
                    </div>
                  );
                }
              }

              return <p key={lIdx}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}
