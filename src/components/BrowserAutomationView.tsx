import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Loader2,
  MousePointerClick,
  Search,
  ShieldAlert,
  Square,
  Type,
} from 'lucide-react';
import { api } from '../lib/api';
import type { BrowserRuntimeStatus } from '../types/openmanus';
import { formatTimestamp } from './StatusLabel';

export function BrowserAutomationView() {
  const [status, setStatus] = useState<BrowserRuntimeStatus | null>(null);
  const [urlInput, setUrlInput] = useState('https://example.com');
  const [inspecting, setInspecting] = useState(false);
  const [actionTarget, setActionTarget] = useState('');
  const [sensitiveConfirmed, setSensitiveConfirmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = async () => {
    try {
      const data = await api.getBrowserStatus();
      setStatus((prev) => ({
        ...data,
        lastInspection: prev?.lastInspection ?? data.lastInspection,
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load browser adapter status');
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleInspect = async (e: FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || inspecting) return;
    setErrorMsg(null);
    setInspecting(true);
    try {
      const res = await api.inspectUrl(urlInput.trim());
      setStatus({
        ...res.status,
        lastInspection: res.inspection,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Inspection failed');
      await loadStatus();
    } finally {
      setInspecting(false);
    }
  };

  const handleTriggerAction = async (action: string) => {
    setErrorMsg(null);
    try {
      await api.triggerBrowserAction(action, actionTarget || urlInput, sensitiveConfirmed);
      await loadStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Browser action unavailable');
      await loadStatus();
    }
  };

  const inspection = status?.lastInspection;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Runtime Status Banner */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Globe className="w-5 h-5 text-cyan-500 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Browser Automation & URL Inspector
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Engine: {status?.engine || 'Checking runtime...'}
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-medium px-2.5 py-1 rounded-md border ${
              status?.automationAvailable
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400'
            }`}
          >
            {status?.automationAvailable ? 'Playwright Ready' : 'Headless Runtime Unavailable'}
          </span>
        </div>

        {status && !status.automationAvailable && (
          <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-medium">Interactive Playwright/Chromium session is not active in this runtime</p>
              <p className="opacity-90">{status.reason}</p>
            </div>
          </div>
        )}
      </section>

      {/* Safe URL Inspection + Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5">
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Public Page Inspector</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Inspect public HTTP/HTTPS pages safely (SSRF-protected; private/local IPs blocked; does not bypass authentication or CAPTCHA).
            </p>
          </div>

          <form onSubmit={handleInspect} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 min-w-0 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm"
              required
            />
            <button
              type="submit"
              disabled={inspecting}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium cursor-pointer shrink-0"
            >
              {inspecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>{inspecting ? 'Inspecting...' : 'Inspect URL'}</span>
            </button>
          </form>

          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500">
              {errorMsg}
            </div>
          )}

          {inspection ? (
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1020] space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <a
                  href={inspection.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-mono text-indigo-600 dark:text-indigo-400 hover:underline truncate"
                >
                  <span>{inspection.url}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
                <span className="font-mono tabular-nums text-slate-500">
                  HTTP {inspection.statusCode} · {inspection.linksCount} links
                </span>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400">Title</div>
                <div className="font-medium text-slate-900 dark:text-white mt-0.5">{inspection.title}</div>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400">Meta Description</div>
                <div className="text-slate-700 dark:text-slate-300 mt-0.5">{inspection.description}</div>
              </div>

              {inspection.headings.length > 0 && (
                <div>
                  <div className="text-slate-500 dark:text-slate-400 mb-1">Extracted Headings</div>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                    {inspection.headings.map((h, i) => (
                      <li key={i} className="truncate">
                        • {h}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div className="text-slate-500 dark:text-slate-400 mb-1">Content Excerpt</div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{inspection.contentPreview}</p>
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
              Enter a public URL and click Inspect URL to fetch metadata, headings, and text summary.
            </div>
          )}
        </section>

        {/* Action Controls & Confirmation Gate */}
        <aside className="space-y-4">
          <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Interactive Session Controls</h3>
            <input
              type="text"
              value={actionTarget}
              onChange={(e) => setActionTarget(e.target.value)}
              placeholder="CSS selector or input target"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-xs"
            />

            <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={sensitiveConfirmed}
                onChange={(e) => setSensitiveConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-400"
              />
              <span>Confirm sensitive actions (form submissions, account edits, purchases)</span>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleTriggerAction('click')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                <MousePointerClick className="w-3.5 h-3.5" />
                <span>Click</span>
              </button>
              <button
                type="button"
                onClick={() => handleTriggerAction('type')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                <Type className="w-3.5 h-3.5" />
                <span>Type</span>
              </button>
              <button
                type="button"
                onClick={() => handleTriggerAction('submit_form')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                <span>Submit Form</span>
              </button>
              <button
                type="button"
                onClick={() => handleTriggerAction('stop')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-medium cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop Session</span>
              </button>
            </div>
          </section>

          <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Browser Audit Logs</h3>
            <div className="max-h-60 overflow-y-auto space-y-2 text-xs">
              {!status?.logs || status.logs.length === 0 ? (
                <p className="text-slate-500 dark:text-slate-400">No browser activity recorded yet.</p>
              ) : (
                status.logs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1020] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                        {log.action}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {formatTimestamp(log.timestamp)}
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 break-words">{log.detail}</div>
                  </div>
                ))
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
