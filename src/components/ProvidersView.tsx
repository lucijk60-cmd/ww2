import { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Loader2, PlayCircle, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import type { ProviderStatus, WorkspaceSettings } from '../types/openmanus';

export function ProvidersView({ onSettingsChanged }: { onSettingsChanged: () => void }) {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    providerId: string;
    ok: boolean;
    latencyMs: number;
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.getProviders();
      setProviders(res.providers);
      setSettings(res.settings);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load model providers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSelectModel = async (providerId: WorkspaceSettings['activeProvider'], modelId: string) => {
    setSaving(true);
    try {
      const { settings: updated } = await api.updateConfig({
        activeProvider: providerId,
        activeModel: modelId,
      });
      setSettings(updated);
      onSettingsChanged();
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (providerId: string, modelId: string) => {
    setTestingId(providerId);
    setTestResult(null);
    try {
      const res = await api.testProvider(providerId, modelId);
      setTestResult({ providerId, ...res });
    } catch (err) {
      setTestResult({
        providerId,
        ok: false,
        latencyMs: 0,
        message: err instanceof Error ? err.message : 'Connection test failed',
      });
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-2">
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
          Model Providers & Server Configuration
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          All provider credentials are managed exclusively through server-side environment secrets and never exposed to the browser. Select an active provider and run a live connection test below.
        </p>
      </section>

      {loadError && (
        <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] text-xs text-slate-500">
          Loading provider configuration...
        </div>
      )}

      {testResult && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            testResult.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {testResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
            <span>{testResult.message}</span>
          </div>
          <span className="font-mono tabular-nums shrink-0">{testResult.latencyMs} ms</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providers.map((provider) => {
          const isActiveProvider = settings?.activeProvider === provider.id;
          const defaultModelForProvider =
            isActiveProvider && settings?.activeModel
              ? settings.activeModel
              : provider.models[0]?.id || '';

          return (
            <section
              key={provider.id}
              className={`p-5 rounded-xl border bg-white dark:bg-[#172033] space-y-4 ${
                isActiveProvider
                  ? 'border-indigo-500'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Cpu className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{provider.name}</h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                      Env: {provider.envHint}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-xs font-medium ${
                    provider.configured
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {provider.configured ? 'Configured' : 'Not Configured'}
                </span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400">{provider.message}</p>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Models
                </label>
                <div className="space-y-1.5">
                  {provider.models.map((m) => {
                    const selected = isActiveProvider && settings?.activeModel === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!provider.configured || saving}
                        onClick={() => handleSelectModel(provider.id, m.id)}
                        className={`w-full px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          selected
                            ? 'border-indigo-500 bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 font-medium'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="truncate">{m.label}</span>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0">
                          {selected ? 'Active' : m.tier}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  {isActiveProvider ? 'Default workspace provider' : 'Click a model to activate'}
                </span>
                <button
                  type="button"
                  disabled={testingId === provider.id}
                  onClick={() => handleTest(provider.id, defaultModelForProvider)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
                >
                  {testingId === provider.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PlayCircle className="w-3.5 h-3.5 text-cyan-500" />
                  )}
                  <span>Test Connection</span>
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {/* Gemini Provider-Specific Settings */}
      {settings && (
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Provider-Specific Runtime Controls</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="block font-medium text-slate-700 dark:text-slate-300">Reasoning / Thinking Level</span>
              <select
                value={settings.thinkingLevel}
                onChange={async (e) => {
                  const updated = await api.updateConfig({
                    thinkingLevel: e.target.value as WorkspaceSettings['thinkingLevel'],
                  });
                  setSettings(updated.settings);
                  onSettingsChanged();
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020]"
              >
                <option value="low">Low (Fastest)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="high">High (Deep Reasoning)</option>
              </select>
            </label>

            <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enableSearchGrounding}
                onChange={async (e) => {
                  const updated = await api.updateConfig({ enableSearchGrounding: e.target.checked });
                  setSettings(updated.settings);
                }}
              />
              <span>Enable Google Search Grounding</span>
            </label>

            <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enableUrlContext}
                onChange={async (e) => {
                  const updated = await api.updateConfig({ enableUrlContext: e.target.checked });
                  setSettings(updated.settings);
                }}
              />
              <span>Enable URL Context Inspection</span>
            </label>
          </div>
        </section>
      )}
    </div>
  );
}
