import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { A2AAgentCard, McpToolInfo } from '../types/openmanus';

export function DocsView() {
  const [tools, setTools] = useState<McpToolInfo[]>([]);
  const [card, setCard] = useState<A2AAgentCard | null>(null);

  useEffect(() => {
    api.getMcpA2a().then((res) => {
      setTools(res.mcpTools);
      setCard(res.a2aCard);
    }).catch(() => {});
  }, []);

  return (
    <div className="max-w-5xl mx-auto space-y-6 text-sm text-slate-700 dark:text-slate-300">
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-2">
        <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
          OpenManus Architecture & Operations Guide
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          OpenManus AI Workspace implements the Think-Act tool-calling agent architecture (`ManusAgent`, `ToolCall` loop, `MultiAgentFlow`, `StrReplaceEditor`, `ChartVisualization`, `MCP` tool registry, and `A2A` capability card) over an Express + TypeScript backend with React 19 UI and Server-Sent Events (SSE).
        </p>
      </section>

      {/* Registered MCP Tools */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Registered OpenManus / MCP Tools ({tools.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {tools.map((t) => (
            <div
              key={t.name}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1020] space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">{t.name}</span>
                <span className="text-[11px] text-slate-400">{t.category}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400">{t.description}</p>
              <div className="text-[11px] font-mono text-slate-500">
                Params: {t.parameters.join(', ') || 'none'}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* A2A Agent Card */}
      {card && (
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">A2A Agent Card</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <span className="text-slate-400">Agent</span>
              <div className="font-medium text-slate-900 dark:text-white mt-0.5">{card.name}</div>
            </div>
            <div>
              <span className="text-slate-400">Protocol</span>
              <div className="font-mono mt-0.5">{card.protocol}</div>
            </div>
            <div>
              <span className="text-slate-400">Supported Flows</span>
              <div className="font-mono mt-0.5">{card.flows.join(', ')}</div>
            </div>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400">
            {card.capabilities.map((cap, idx) => (
              <li key={idx}>{cap}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Render Deployment & Limitations */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3 text-xs leading-relaxed">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Render Deployment & Known Limitations</h3>
        <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-400">
          <li>
            <strong>Database Persistence:</strong> Configure <code className="font-mono">DATABASE_URL</code> (included in <code className="font-mono">render.yaml</code>) to persist tasks, conversations, settings, and project metadata in PostgreSQL across Render restarts.
          </li>
          <li>
            <strong>Ephemeral Filesystem on Render Free Tier:</strong> Generated workspace files under <code className="font-mono">.openmanus-workspaces</code> live on the container filesystem. Export projects as ZIP or attach a Render Persistent Disk on paid plans for durable file storage.
          </li>
          <li>
            <strong>Headless Browser Automation:</strong> Render Free web services do not bundle Chromium or support persistent long-running browser sessions. The Browser Automation panel honestly reports when Playwright is unavailable and provides SSRF-safe public URL inspection.
          </li>
          <li>
            <strong>Free Service Sleep:</strong> Render Free web services spin down after inactivity; first request after idle may take ~30–50 seconds.
          </li>
        </ul>
      </section>
    </div>
  );
}
