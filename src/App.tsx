import { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { api, ApiError, clearWorkspaceAccessKey, setWorkspaceAccessKey } from './lib/api';
import type { AgentTask, NavSection, NotificationItem, Project, ThemeMode } from './types/openmanus';
import { WorkspaceShell } from './components/WorkspaceShell';
import { DashboardView } from './components/DashboardView';
import { AssistantView } from './components/AssistantView';
import { WebsiteBuilderView } from './components/WebsiteBuilderView';
import { SoftwareDevView } from './components/SoftwareDevView';
import { BrowserAutomationView } from './components/BrowserAutomationView';
import { ProjectsView } from './components/ProjectsView';
import { FileManagerView } from './components/FileManagerView';
import { TasksHistoryView } from './components/TasksHistoryView';
import { ProvidersView } from './components/ProvidersView';
import { SettingsView } from './components/SettingsView';
import { DocsView } from './components/DocsView';

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [initialLoading, setInitialLoading] = useState(true);
  const [backendOnline, setBackendOnline] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [authUnlocked, setAuthUnlocked] = useState(true);
  const [accessInput, setAccessInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [activeModel, setActiveModel] = useState('gemini-4-hydrogen');
  const [activeProvider, setActiveProvider] = useState('gemini');
  const [databaseMode, setDatabaseMode] = useState<'postgresql' | 'local-json'>('local-json');
  const [geminiConfigured, setGeminiConfigured] = useState(false);

  const [stats, setStats] = useState({
    totalTasks: 0,
    completedTasks: 0,
    runningTasks: 0,
    failedTasks: 0,
    cancelledTasks: 0,
  });
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState('');
  const [recentTasks, setRecentTasks] = useState<AgentTask[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [pendingQuickPrompt, setPendingQuickPrompt] = useState<string | null>(null);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const refreshWorkspace = useCallback(async () => {
    try {
      const authStatus = await api.getAuthStatus();
      setAuthRequired(authStatus.required);
      if (authStatus.required) {
        try {
          const [dash, projRes, cfgRes] = await Promise.all([
            api.getDashboard(),
            api.listProjects(),
            api.getConfig(),
          ]);
          setAuthUnlocked(true);
          setBackendOnline(true);
          setStats(dash.stats);
          setActiveModel(dash.activeModel);
          setActiveProvider(dash.activeProvider);
          setDatabaseMode(dash.databaseMode);
          setGeminiConfigured(dash.geminiConfigured);
          setRecentTasks(dash.recentTasks);
          setNotifications(dash.notifications);
          setProjects(projRes.projects);
          setTheme(cfgRes.settings.theme);
          if (projRes.projects.length > 0) {
            setActiveProjectId((prev) =>
              prev && projRes.projects.some((p) => p.id === prev) ? prev : projRes.projects[0].id
            );
          }
        } catch (innerErr) {
          if (innerErr instanceof ApiError && innerErr.status === 401) {
            clearWorkspaceAccessKey();
            setAuthUnlocked(false);
            setBackendOnline(true);
            return;
          }
          throw innerErr;
        }
        return;
      }

      setAuthUnlocked(true);
      const [dash, projRes, cfgRes] = await Promise.all([
        api.getDashboard(),
        api.listProjects(),
        api.getConfig(),
      ]);
      setBackendOnline(true);
      setStats(dash.stats);
      setActiveModel(dash.activeModel);
      setActiveProvider(dash.activeProvider);
      setDatabaseMode(dash.databaseMode);
      setGeminiConfigured(dash.geminiConfigured);
      setRecentTasks(dash.recentTasks);
      setNotifications(dash.notifications);
      setProjects(projRes.projects);
      setTheme(cfgRes.settings.theme);

      if (projRes.projects.length > 0) {
        setActiveProjectId((prev) =>
          prev && projRes.projects.some((p) => p.id === prev) ? prev : projRes.projects[0].id
        );
      }
    } catch {
      setBackendOnline(false);
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  const handleUnlockWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessInput.trim()) return;
    setAuthSubmitting(true);
    setAuthError('');
    try {
      await api.verifyAccessKey(accessInput.trim());
      setWorkspaceAccessKey(accessInput.trim());
      setAccessInput('');
      setAuthUnlocked(true);
      await refreshWorkspace();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid workspace access key.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleToggleTheme = async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await api.updateConfig({ theme: next }).catch(() => {});
  };

  const handleMarkNotificationsRead = async () => {
    await api.markNotificationsRead().catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleQuickTask = (prompt: string) => {
    setPendingQuickPrompt(prompt);
    setActiveNav('assistant');
  };

  const handleOpenProject = (projectId: string, target: 'website-builder' | 'software-dev' | 'files') => {
    setActiveProjectId(projectId);
    setActiveNav(target);
  };

  const handleClearHistory = async () => {
    await api.clearHistory();
    await refreshWorkspace();
  };

  if (authRequired && !authUnlocked) {
    return (
      <div className="min-h-screen bg-[#0b0e14] text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={(e) => void handleUnlockWorkspace(e)}
          className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121620] p-6 space-y-4 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-white">OpenManus AI Workspace</h1>
              <p className="text-xs text-slate-400">Enter your workspace access key to continue</p>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="workspace-key" className="block text-xs font-medium text-slate-300">
              Workspace Access Key
            </label>
            <input
              id="workspace-key"
              type="password"
              autoFocus
              value={accessInput}
              onChange={(e) => setAccessInput(e.target.value)}
              placeholder="Paste WORKSPACE_ACCESS_KEY"
              className="w-full rounded-lg border border-slate-700 bg-[#0b0e14] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {authError && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authSubmitting || !accessInput.trim()}
            className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition-colors"
          >
            {authSubmitting ? 'Verifying...' : 'Unlock Workspace'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <WorkspaceShell
      activeNav={activeNav}
      onNavigate={setActiveNav}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      activeModel={activeModel}
      backendOnline={backendOnline}
      notifications={notifications}
      onMarkNotificationsRead={handleMarkNotificationsRead}
      recentTasks={recentTasks}
    >
      {activeNav === 'dashboard' && (
        <DashboardView
          loading={initialLoading}
          stats={stats}
          activeModel={activeModel}
          activeProvider={activeProvider}
          databaseMode={databaseMode}
          backendOnline={backendOnline}
          geminiConfigured={geminiConfigured}
          recentProjects={projects.slice(0, 6)}
          recentTasks={recentTasks}
          onQuickTask={handleQuickTask}
          onRetryConnection={() => void refreshWorkspace()}
          onNavigate={setActiveNav}
          onOpenProject={handleOpenProject}
        />
      )}

      {activeNav === 'assistant' && (
        <AssistantView
          projects={projects}
          pendingQuickPrompt={pendingQuickPrompt}
          onConsumeQuickPrompt={() => setPendingQuickPrompt(null)}
          onDataChanged={() => void refreshWorkspace()}
        />
      )}

      {activeNav === 'website-builder' && (
        <WebsiteBuilderView
          projects={projects}
          activeProjectId={activeProjectId}
          onSelectProject={setActiveProjectId}
          onProjectsChanged={refreshWorkspace}
        />
      )}

      {activeNav === 'software-dev' && (
        <SoftwareDevView
          projects={projects}
          activeProjectId={activeProjectId}
          onSelectProject={setActiveProjectId}
          onProjectsChanged={refreshWorkspace}
        />
      )}

      {activeNav === 'browser' && <BrowserAutomationView />}

      {activeNav === 'projects' && (
        <ProjectsView
          projects={projects}
          onProjectsChanged={refreshWorkspace}
          onOpenProject={handleOpenProject}
        />
      )}

      {activeNav === 'files' && (
        <FileManagerView
          projects={projects}
          activeProjectId={activeProjectId}
          onSelectProject={setActiveProjectId}
        />
      )}

      {activeNav === 'tasks' && <TasksHistoryView onDataChanged={() => void refreshWorkspace()} />}

      {activeNav === 'providers' && <ProvidersView onSettingsChanged={() => void refreshWorkspace()} />}

      {activeNav === 'settings' && (
        <SettingsView
          onSettingsChanged={() => void refreshWorkspace()}
          onClearHistory={handleClearHistory}
        />
      )}

      {activeNav === 'docs' && <DocsView />}
    </WorkspaceShell>
  );
}
