import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Code2,
  Database,
  FolderKanban,
  MonitorSmartphone,
  Plus,
  RefreshCw,
  Server,
} from 'lucide-react';
import type { AgentTask, NavSection, Project } from '../types/openmanus';
import { formatDuration, formatTimestamp, TaskStatusText } from './StatusLabel';

interface DashboardViewProps {
  loading: boolean;
  stats: {
    totalTasks: number;
    completedTasks: number;
    runningTasks: number;
    failedTasks: number;
    cancelledTasks: number;
  };
  activeModel: string;
  activeProvider: string;
  databaseMode: 'postgresql' | 'local-json';
  backendOnline: boolean;
  geminiConfigured: boolean;
  recentProjects: Project[];
  recentTasks: AgentTask[];
  onQuickTask: (prompt: string) => void;
  onRetryConnection: () => void;
  onNavigate: (nav: NavSection) => void;
  onOpenProject: (projectId: string, target: 'website-builder' | 'software-dev' | 'files') => void;
}

export function DashboardView({
  loading,
  stats,
  activeModel,
  activeProvider,
  databaseMode,
  backendOnline,
  geminiConfigured,
  recentProjects,
  recentTasks,
  onQuickTask,
  onRetryConnection,
  onNavigate,
  onOpenProject,
}: DashboardViewProps) {
  const [quickPrompt, setQuickPrompt] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim()) return;
    onQuickTask(quickPrompt.trim());
    setQuickPrompt('');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {!backendOnline && (
        <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-600 dark:text-rose-400">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Backend API is unreachable. Check that the Express server is running and retry.</span>
          </div>
          <button
            type="button"
            onClick={onRetryConnection}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium hover:bg-rose-500 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Connection</span>
          </button>
        </div>
      )}

      {/* Welcome & Quick Task Bar */}
      <section className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white tracking-tight">
              OpenManus AI Workspace
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Orchestrate multi-step tool-calling agents, generate websites, edit software projects, and inspect execution logs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New AI Task</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            placeholder="Describe a task for OpenManus (e.g., Audit starter files or research React 19 patterns)..."
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!quickPrompt.trim() || !backendOnline}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-cyan-600 hover:bg-slate-800 dark:hover:bg-cyan-500 disabled:opacity-40 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Run Task</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* Real Backend KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          [0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-2"
            >
              <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-7 w-12 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))
        ) : (
          <>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Tasks</div>
              <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                {stats.totalTasks}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Recorded in store</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Completed Tasks</div>
              <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {stats.completedTasks}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Verified runs</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Running Tasks</div>
              <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-cyan-600 dark:text-cyan-400">
                {stats.runningTasks}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Active agent loops</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Failed Tasks</div>
              <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {stats.failedTasks}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Errors captured</div>
            </div>
          </>
        )}
      </section>

      {/* Runtime & Connection Row */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex items-start gap-3">
          <Bot className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active AI Model</div>
            <div className="mt-0.5 text-sm font-mono font-medium text-slate-900 dark:text-white truncate">
              {activeModel}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Provider: {activeProvider} · {geminiConfigured ? 'API Key Ready' : 'Server Key Unset'}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex items-start gap-3">
          <Server className="w-5 h-5 text-cyan-500 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">Backend Connection</div>
            <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white">
              {backendOnline ? 'Express API Connected' : 'Disconnected'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              SSE streaming & sandboxed tools
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex items-start gap-3">
          <Database className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">Persistence Engine</div>
            <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white">
              {databaseMode === 'postgresql' ? 'PostgreSQL (DATABASE_URL)' : 'Local JSON Store'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {databaseMode === 'postgresql'
                ? 'Durable relational storage active'
                : 'File-backed local development store'}
            </div>
          </div>
        </div>
      </section>

      {/* Workspaces & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Projects</h3>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {recentProjects.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 dark:text-slate-400 text-center">
                No projects created yet. Create a project in Website Builder or Software Developer.
              </div>
            ) : (
              recentProjects.map((proj) => (
                <div key={proj.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {proj.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {proj.framework} · {proj.kind} · Updated {formatTimestamp(proj.updatedAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id, proj.kind === 'website' ? 'website-builder' : 'software-dev')}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                      title="Open in Studio"
                    >
                      {proj.kind === 'website' ? (
                        <MonitorSmartphone className="w-3.5 h-3.5" />
                      ) : (
                        <Code2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id, 'files')}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                      title="Open in File Manager"
                    >
                      <FolderKanban className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Task Execution History</h3>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              View history
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {recentTasks.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 dark:text-slate-400 text-center">
                No tasks executed yet. Submit a prompt above to start your first OpenManus run.
              </div>
            ) : (
              recentTasks.slice(0, 6).map((task) => (
                <div key={task.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                      <span>{task.flowType.replace('_', ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatDuration(task.durationMs)}</span>
                    </div>
                  </div>
                  <TaskStatusText status={task.status} />
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
