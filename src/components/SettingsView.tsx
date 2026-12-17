import { useEffect, useState } from 'react';
import { Check, Save, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { HealthResponse, Project, WorkspaceSettings } from '../types/openmanus';

export function SettingsView({
  onSettingsChanged,
  onClearHistory,
}: {
  onSettingsChanged: () => void;
  onClearHistory: () => Promise<void>;
}) {
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    void Promise.all([api.getConfig(), api.getHealth()]).then(([cfg, h]) => {
      setSettings(cfg.settings);
      setHealth(h);
    });
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const res = await api.updateConfig(settings);
      setSettings(res.settings);
      onSettingsChanged();
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="p-6 text-sm text-slate-500">Loading settings...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* General & Theme */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            General & Workspace Settings
          </h2>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer"
          >
            {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{savedNotice ? 'Saved' : saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1.5">
            <span className="block font-medium text-slate-700 dark:text-slate-300">Workspace Name</span>
            <input
              type="text"
              value={settings.workspaceName}
              onChange={(e) => setSettings({ ...settings, workspaceName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020]"
            />
          </label>

          <label className="space-y-1.5">
            <span className="block font-medium text-slate-700 dark:text-slate-300">Theme</span>
            <select
              value={settings.theme}
              onChange={(e) => setSettings({ ...settings, theme: e.target.value as 'dark' | 'light' })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020]"
            >
              <option value="dark">Dark Mode</option>
              <option value="light">Light Mode</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="block font-medium text-slate-700 dark:text-slate-300">Default Project Framework</span>
            <select
              value={settings.defaultFramework}
              onChange={(e) =>
                setSettings({ ...settings, defaultFramework: e.target.value as Project['framework'] })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020]"
            >
              <option value="html-tailwind">HTML + Tailwind</option>
              <option value="react-vite">React + Vite</option>
              <option value="node-express">Node.js + Express</option>
              <option value="typescript-lib">TypeScript Library</option>
              <option value="python-fastapi">Python FastAPI</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="block font-medium text-slate-700 dark:text-slate-300">Max Agent Tool Steps (1–20)</span>
            <input
              type="number"
              min={1}
              max={20}
              value={settings.maxAgentSteps}
              onChange={(e) => setSettings({ ...settings, maxAgentSteps: Number(e.target.value) || 8 })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] font-mono tabular-nums"
            />
          </label>
        </div>
      </section>

      {/* Security & Browser Policies */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3 text-xs">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Security & Browser Runtime Policy</h3>
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.requireBrowserActionConfirm}
            onChange={(e) => setSettings({ ...settings, requireBrowserActionConfirm: e.target.checked })}
          />
          <span>Require explicit confirmation before sensitive browser actions (form submit, payments, account edits)</span>
        </label>
        <p className="text-slate-500 dark:text-slate-400">
          Workspace filesystem access is strictly confined to individual project directories, and project verification executes only allowlisted syntax/test commands without shell interpolation.
        </p>
      </section>

      {/* Runtime Diagnostics */}
      {health && (
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Runtime & Storage Diagnostics</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <div className="text-slate-400">Database Mode</div>
              <div className="font-mono mt-0.5 text-slate-900 dark:text-white">{health.databaseMode}</div>
            </div>
            <div>
              <div className="text-slate-400">Server Uptime</div>
              <div className="font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
                {health.uptimeSeconds} s
              </div>
            </div>
            <div>
              <div className="text-slate-400">Gemini Secret</div>
              <div className="font-mono mt-0.5 text-slate-900 dark:text-white">
                {health.geminiConfigured ? 'Configured' : 'Unset'}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Playwright Runtime</div>
              <div className="font-mono mt-0.5 text-slate-900 dark:text-white">
                {health.playwrightAvailable ? 'Available' : 'Unavailable'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Data Management */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Data Management</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Clear saved conversations, task history, and browser audit logs (projects and files remain intact).
          </p>
        </div>

        {confirmClear ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await onClearHistory();
                setConfirmClear(false);
              }}
              className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium cursor-pointer"
            >
              Confirm Clear
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-medium cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Task & Chat History</span>
          </button>
        )}
      </section>
    </div>
  );
}
