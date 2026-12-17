import { useEffect, useMemo, useState } from 'react';
import { Eye, Search, Square, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import type { AgentTask, TaskStatus } from '../types/openmanus';
import { formatDuration, formatTimestamp, TaskStatusText } from './StatusLabel';

export function TasksHistoryView({ onDataChanged }: { onDataChanged: () => void }) {
  const [filter, setFilter] = useState<'all' | TaskStatus>('all');
  const [search, setSearch] = useState('');
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [selectedTask, setSelectedTask] = useState<AgentTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTasks = async (statusFilter: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { tasks: list } = await api.listTasks(statusFilter);
      setTasks(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load task history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTasks(filter);
  }, [filter]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.model.toLowerCase().includes(q)
    );
  }, [tasks, search]);

  const handleCancel = async (id: string) => {
    await api.cancelTask(id);
    await loadTasks(filter);
    onDataChanged();
  };

  const handleDelete = async (id: string) => {
    await api.deleteTask(id);
    if (selectedTask?.id === id) setSelectedTask(null);
    await loadTasks(filter);
    onDataChanged();
  };

  const filters: Array<{ id: 'all' | TaskStatus; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'running', label: 'Running' },
    { id: 'completed', label: 'Completed' },
    { id: 'failed', label: 'Failed' },
    { id: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                filter === f.id
                  ? 'bg-white dark:bg-[#172033] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks or IDs..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#172033] text-xs w-48 sm:w-60"
            />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredTasks.length} record(s)
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Task</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Model</th>
                  <th className="px-3 py-3 font-medium text-right">Duration</th>
                  <th className="px-3 py-3 font-medium">Created</th>
                  <th className="px-3 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      Loading task history...
                    </td>
                  </tr>
                ) : filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No tasks match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => (
                    <tr
                      key={task.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        selectedTask?.id === task.id ? 'bg-indigo-600/10' : ''
                      }`}
                    >
                      <td className="px-4 py-3 max-w-[260px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{task.title}</div>
                        <div className="text-[11px] font-mono text-slate-400 truncate">{task.id}</div>
                      </td>
                      <td className="px-3 py-3">
                        <TaskStatusText status={task.status} />
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600 dark:text-slate-300">{task.model}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatDuration(task.durationMs)}
                      </td>
                      <td className="px-3 py-3 tabular-nums text-slate-500 whitespace-nowrap">
                        {formatTimestamp(task.createdAt)}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedTask(task)}
                            className="p-1.5 rounded text-slate-400 hover:text-indigo-500 cursor-pointer"
                            title="Inspect task details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {task.status === 'running' && (
                            <button
                              type="button"
                              onClick={() => handleCancel(task.id)}
                              className="p-1.5 rounded text-slate-400 hover:text-amber-500 cursor-pointer"
                              title="Cancel task"
                            >
                              <Square className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(task.id)}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                            title="Delete record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Task Details Panel */}
        <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-white">Task Details</span>
            {selectedTask && (
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="p-4 space-y-3 text-xs overflow-y-auto max-h-[580px]">
            {!selectedTask ? (
              <p className="text-slate-500 dark:text-slate-400">
                Select a task row to inspect its prompt, execution steps, result summary, and error trace.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <TaskStatusText status={selectedTask.status} />
                  <span className="font-mono tabular-nums text-slate-400">
                    {formatDuration(selectedTask.durationMs)}
                  </span>
                </div>
                <div>
                  <div className="text-slate-400">Prompt</div>
                  <p className="mt-1 text-slate-800 dark:text-slate-200 whitespace-pre-wrap">{selectedTask.prompt}</p>
                </div>
                {selectedTask.summary && (
                  <div>
                    <div className="text-slate-400">Result Summary</div>
                    <p className="mt-1 text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                      {selectedTask.summary}
                    </p>
                  </div>
                )}
                {selectedTask.error && (
                  <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-500">
                    {selectedTask.error}
                  </div>
                )}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="font-semibold text-slate-600 dark:text-slate-300">
                    Execution Steps ({selectedTask.steps.length})
                  </div>
                  {selectedTask.steps.map((s) => (
                    <div key={s.id} className="p-2 rounded bg-slate-50 dark:bg-[#0B1020] border border-slate-200 dark:border-slate-800">
                      <div className="font-medium">
                        {s.stepNumber}. {s.title}
                      </div>
                      <pre className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-pre-wrap break-words">
                        {s.detail}
                      </pre>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
