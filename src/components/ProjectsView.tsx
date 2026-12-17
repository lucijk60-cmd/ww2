import { useMemo, useState, type FormEvent } from 'react';
import { Check, Code2, Download, FolderOpen, MonitorSmartphone, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import type { Project } from '../types/openmanus';
import { formatTimestamp } from './StatusLabel';

interface ProjectsViewProps {
  projects: Project[];
  onProjectsChanged: () => Promise<void>;
  onOpenProject: (projectId: string, target: 'website-builder' | 'software-dev' | 'files') => void;
}

export function ProjectsView({ projects, onProjectsChanged, onOpenProject }: ProjectsViewProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [framework, setFramework] = useState<Project['framework']>('html-tailwind');
  const [kind, setKind] = useState<Project['kind']>('website');

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | Project['kind']>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (kindFilter !== 'all' && p.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.framework.toLowerCase().includes(q)
      );
    });
  }, [projects, search, kindFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setErrorMsg(null);
    try {
      await api.createProject({ name: name.trim(), description: description.trim(), framework, kind });
      setName('');
      setDescription('');
      await onProjectsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create project');
    }
  };

  const handleSaveRename = async (id: string) => {
    if (!editName.trim()) return;
    setErrorMsg(null);
    try {
      await api.updateProject(id, { name: editName.trim(), description: editDesc.trim() });
      setEditingId(null);
      await onProjectsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update project');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteProject(id);
      setConfirmDeleteId(null);
      await onProjectsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete project');
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">Create New Project</h2>
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Project name"
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm"
            required
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description"
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm"
          />
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as Project['kind'])}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm"
          >
            <option value="website">Website</option>
            <option value="software">Software</option>
            <option value="general">General</option>
          </select>
          <select
            value={framework}
            onChange={(e) => setFramework(e.target.value as Project['framework'])}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm"
          >
            <option value="html-tailwind">HTML + Tailwind</option>
            <option value="react-vite">React + Vite</option>
            <option value="node-express">Node.js + Express</option>
            <option value="typescript-lib">TypeScript Library</option>
            <option value="python-fastapi">Python FastAPI</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create</span>
          </button>
        </form>
        {errorMsg && <div className="text-xs text-rose-500">{errorMsg}</div>}
      </section>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 w-fit">
          {(['all', 'website', 'software', 'general'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                kindFilter === k
                  ? 'bg-white dark:bg-[#172033] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {k}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter projects..."
            className="pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#172033] text-xs w-full sm:w-64"
          />
        </div>
      </div>

      {filteredProjects.length === 0 ? (
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] text-center text-sm text-slate-500 dark:text-slate-400">
          No projects match your current filter.
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map((proj) => (
            <div
              key={proj.id}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col justify-between gap-4"
            >
              {editingId === proj.id ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-xs font-medium"
                  />
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-xs"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSaveRename(proj.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 text-white text-xs cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">{proj.name}</h3>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {proj.framework}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {proj.description || 'No description provided.'}
                  </p>
                  <div className="text-[11px] text-slate-400 tabular-nums pt-1">
                    {proj.kind} · Updated {formatTimestamp(proj.updatedAt)}
                    {proj.lastBuildStatus && proj.lastBuildStatus !== 'idle' ? ` · Build: ${proj.lastBuildStatus}` : ''}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenProject(proj.id, 'website-builder')}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Open in Website Builder"
                  >
                    <MonitorSmartphone className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProject(proj.id, 'software-dev')}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Open in Software Developer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProject(proj.id, 'files')}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="Open in File Manager"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                  <a
                    href={`/api/projects/${encodeURIComponent(proj.id)}/export-zip`}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                    title="Download ZIP"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(proj.id);
                      setEditName(proj.name);
                      setEditDesc(proj.description);
                    }}
                    className="p-2 rounded-lg text-slate-400 hover:text-indigo-500 cursor-pointer"
                    title="Rename project"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {confirmDeleteId === proj.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDelete(proj.id)}
                        className="px-2.5 py-1 rounded bg-rose-600 text-white text-xs cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(proj.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                      title="Delete project"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
