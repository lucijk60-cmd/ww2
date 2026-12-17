import { useEffect, useState, type FormEvent } from 'react';
import {
  Bug,
  CheckCircle2,
  Download,
  FileCode2,
  FlaskConical,
  FolderPlus,
  Loader2,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { api, runAgentStream } from '../lib/api';
import type { Project, ProjectFileEntry, TaskStep } from '../types/openmanus';

interface SoftwareDevViewProps {
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onProjectsChanged: () => Promise<void>;
}

export function SoftwareDevView({
  projects,
  activeProjectId,
  onSelectProject,
  onProjectsChanged,
}: SoftwareDevViewProps) {
  const [prompt, setPrompt] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newFramework, setNewFramework] = useState<Project['framework']>('node-express');

  const [files, setFiles] = useState<ProjectFileEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState('');
  const [code, setCode] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [runningAgent, setRunningAgent] = useState(false);
  const [checkingMode, setCheckingMode] = useState<string | null>(null);
  const [steps, setSteps] = useState<TaskStep[]>([]);
  const [outputText, setOutputText] = useState('');
  const [checkResult, setCheckResult] = useState<{
    ok: boolean;
    mode: string;
    summary: string;
    logs: string[];
    errors: string[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentProject = projects.find((p) => p.id === activeProjectId) || projects[0];

  const loadFiles = async (projId: string) => {
    try {
      const { files: list } = await api.listProjectFiles(projId);
      setFiles(list);
      const firstFile = list.find((f) => f.type === 'file');
      if (firstFile && (!selectedFile || !list.some((f) => f.path === selectedFile))) {
        await openFile(projId, firstFile.path);
      }
    } catch {
      setFiles([]);
    }
  };

  const openFile = async (projId: string, filePath: string) => {
    try {
      const { file } = await api.readProjectFile(projId, filePath);
      setSelectedFile(file.path);
      setCode(file.content);
      setDirty(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read file');
    }
  };

  useEffect(() => {
    if (currentProject) {
      void loadFiles(currentProject.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProject?.id]);

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const { project } = await api.createProject({
        name: newName.trim(),
        description: 'Software Engineering Workspace',
        framework: newFramework,
        kind: 'software',
      });
      await onProjectsChanged();
      onSelectProject(project.id);
      setNewName('');
      setShowNewForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Project creation failed');
    }
  };

  const handleSave = async () => {
    if (!currentProject || !selectedFile) return;
    setSaving(true);
    try {
      await api.writeProjectFile(currentProject.id, selectedFile, code);
      setDirty(false);
      await loadFiles(currentProject.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleRunCheck = async (mode: 'validate' | 'build' | 'test' | 'lint') => {
    if (!currentProject || checkingMode) return;
    setErrorMsg(null);
    setCheckingMode(mode);
    try {
      const { result } = await api.runProjectCheck(currentProject.id, mode);
      setCheckResult(result);
      await onProjectsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Check failed');
    } finally {
      setCheckingMode(null);
    }
  };

  const runDevTask = async (taskPrompt: string) => {
    if (!currentProject || !taskPrompt.trim() || runningAgent) return;
    setErrorMsg(null);
    setRunningAgent(true);
    setSteps([]);
    setOutputText('');

    try {
      await runAgentStream(
        {
          prompt: taskPrompt,
          flowType: 'software_developer',
          projectId: currentProject.id,
          createConversation: false,
        },
        {
          onStep: (s) => setSteps((prev) => [...prev, s]),
          onFilesChanged: (projId) => void loadFiles(projId),
          onCompleted: async (_task, finalText) => {
            setOutputText(finalText);
            setRunningAgent(false);
            await loadFiles(currentProject.id);
            if (selectedFile) {
              await openFile(currentProject.id, selectedFile).catch(() => {});
            }
            await onProjectsChanged();
          },
          onError: (err) => {
            setErrorMsg(err);
            setRunningAgent(false);
          },
        }
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Execution failed');
      setRunningAgent(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      {/* Top Toolbar */}
      <section className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={currentProject?.id || ''}
              onChange={(e) => onSelectProject(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm font-medium"
              aria-label="Select software project"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.framework})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowNewForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleRunCheck('lint')}
              disabled={!currentProject || Boolean(checkingMode)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium cursor-pointer"
            >
              {checkingMode === 'lint' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-500" />
              ) : (
                <Play className="w-3.5 h-3.5 text-cyan-500" />
              )}
              <span>Run Lint / Syntax</span>
            </button>
            <button
              type="button"
              onClick={() => handleRunCheck('test')}
              disabled={!currentProject || Boolean(checkingMode)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium cursor-pointer"
            >
              {checkingMode === 'test' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
              ) : (
                <FlaskConical className="w-3.5 h-3.5 text-emerald-500" />
              )}
              <span>Run Tests</span>
            </button>
            {currentProject && (
              <a
                href={`/api/projects/${encodeURIComponent(currentProject.id)}/export-zip`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export ZIP</span>
              </a>
            )}
          </div>
        </div>

        {showNewForm && (
          <form
            onSubmit={handleCreateProject}
            className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Project name (e.g., task-api-service)"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
              required
            />
            <select
              value={newFramework}
              onChange={(e) => setNewFramework(e.target.value as Project['framework'])}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
            >
              <option value="node-express">Node.js + Express</option>
              <option value="typescript-lib">TypeScript Library</option>
              <option value="python-fastapi">Python FastAPI</option>
              <option value="react-vite">React + Vite</option>
              <option value="html-tailwind">HTML / JS</option>
            </select>
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer"
            >
              Create Software Project
            </button>
          </form>
        )}

        {/* Quick Dev Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={runningAgent || !selectedFile}
            onClick={() => runDevTask(`Explain the architecture and logic of ${selectedFile} and related files.`)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer disabled:opacity-40"
          >
            Explain {selectedFile || 'Code'}
          </button>
          <button
            type="button"
            disabled={runningAgent || !currentProject}
            onClick={() =>
              runDevTask(
                `Inspect all files in the workspace, run run_project_check, and fix any bugs or syntax issues.`
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer disabled:opacity-40"
          >
            <Bug className="w-3.5 h-3.5 text-amber-500" />
            <span>Debug & Fix</span>
          </button>
          <button
            type="button"
            disabled={runningAgent || !selectedFile}
            onClick={() => runDevTask(`Refactor ${selectedFile} for modularity and clarity without breaking behavior.`)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer disabled:opacity-40"
          >
            <Wrench className="w-3.5 h-3.5 text-indigo-500" />
            <span>Refactor File</span>
          </button>
          <button
            type="button"
            disabled={runningAgent || !currentProject}
            onClick={() =>
              runDevTask(
                `Create unit tests using Node's built-in node:test runner in a *.test.js file and verify them with run_project_check (mode: "test").`
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer disabled:opacity-40"
          >
            <FlaskConical className="w-3.5 h-3.5 text-emerald-500" />
            <span>Generate & Run Tests</span>
          </button>
        </div>

        {/* Custom Coding Instruction */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (prompt.trim()) {
              const p = prompt.trim();
              setPrompt('');
              void runDevTask(p);
            }
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Instruct OpenManus Developer (e.g., Add a REST endpoint module with unit tests)..."
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm"
          />
          <button
            type="submit"
            disabled={!prompt.trim() || runningAgent || !currentProject}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            {runningAgent ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{runningAgent ? 'Executing...' : 'Execute Task'}</span>
          </button>
        </form>

        {errorMsg && (
          <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Main Split View: Explorer | Editor | Output & Verification */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr_340px] gap-4 min-h-[520px]">
        {/* File Explorer */}
        <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-semibold">
            <span>Workspace Files</span>
            <button
              type="button"
              onClick={() => currentProject && void loadFiles(currentProject.id)}
              className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              title="Refresh files"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {files
              .filter((f) => f.type === 'file')
              .map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => currentProject && void openFile(currentProject.id, file.path)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer ${
                    selectedFile === file.path
                      ? 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-medium'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-mono">{file.path}</span>
                </button>
              ))}
          </div>
        </aside>

        {/* Source Code Editor */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col overflow-hidden">
          <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
              {selectedFile || 'No file selected'}
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty || saving || !selectedFile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : dirty ? 'Save' : 'Saved'}</span>
            </button>
          </div>
          <textarea
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setDirty(true);
            }}
            spellCheck={false}
            className="flex-1 min-h-[460px] w-full p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed focus:outline-none resize-none"
          />
        </section>

        {/* Execution Trace & Test/Build Output */}
        <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
            Execution & Verification
          </div>
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
            {checkResult && (
              <div
                className={`p-3 rounded-lg border space-y-1.5 ${
                  checkResult.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10'
                    : 'border-rose-500/30 bg-rose-500/10'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {checkResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  )}
                  <span>{checkResult.summary}</span>
                </div>
                <pre className="font-mono text-[11px] whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                  {checkResult.logs.join('\n')}
                </pre>
                {checkResult.errors.length > 0 && (
                  <pre className="font-mono text-[11px] whitespace-pre-wrap text-rose-500">
                    {checkResult.errors.join('\n')}
                  </pre>
                )}
              </div>
            )}

            {outputText && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1020]">
                <div className="font-semibold mb-1 text-slate-900 dark:text-white">Agent Report</div>
                <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {outputText}
                </p>
              </div>
            )}

            {steps.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-500 dark:text-slate-400">Tool Steps</div>
                {steps.map((s) => (
                  <div
                    key={s.id}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1020]"
                  >
                    <div className="font-medium text-slate-800 dark:text-slate-200">
                      {s.stepNumber}. {s.title}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!checkResult && !outputText && steps.length === 0 && (
              <div className="text-slate-500 dark:text-slate-400">
                Run Lint/Syntax, Run Tests, or execute an AI coding instruction to inspect real verification output here.
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
