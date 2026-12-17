import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  FolderPlus,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  Save,
  Smartphone,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api, runAgentStream } from '../lib/api';
import type { Project, ProjectFileEntry, TaskStep } from '../types/openmanus';

interface WebsiteBuilderViewProps {
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onProjectsChanged: () => Promise<void>;
}

export function WebsiteBuilderView({
  projects,
  activeProjectId,
  onSelectProject,
  onProjectsChanged,
}: WebsiteBuilderViewProps) {
  const [prompt, setPrompt] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [framework, setFramework] = useState<Project['framework']>('html-tailwind');
  const [showNewModal, setShowNewModal] = useState(false);

  const [files, setFiles] = useState<ProjectFileEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [fileContent, setFileContent] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [steps, setSteps] = useState<TaskStep[]>([]);
  const [agentSummary, setAgentSummary] = useState('');
  const [buildResult, setBuildResult] = useState<{
    ok: boolean;
    summary: string;
    logs: string[];
    errors: string[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(1);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [activeTab, setActiveTab] = useState<'preview' | 'code' | 'logs'>('preview');

  const currentProject = projects.find((p) => p.id === activeProjectId) || projects[0];

  const loadFiles = async (projId: string) => {
    try {
      const { files: list } = await api.listProjectFiles(projId);
      setFiles(list);
      const htmlEntry = list.find((f) => f.path === 'index.html') || list.find((f) => f.type === 'file');
      if (htmlEntry && (!selectedFile || !list.some((f) => f.path === selectedFile))) {
        await openFile(projId, htmlEntry.path);
      }
    } catch {
      setFiles([]);
    }
  };

  const openFile = async (projId: string, filePath: string) => {
    try {
      const { file } = await api.readProjectFile(projId, filePath);
      setSelectedFile(file.path);
      setFileContent(file.content);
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
        description: newDesc.trim() || 'Generated via Website Builder',
        framework,
        kind: 'website',
      });
      await onProjectsChanged();
      onSelectProject(project.id);
      setNewName('');
      setNewDesc('');
      setShowNewModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create project');
    }
  };

  const handleSaveFile = async () => {
    if (!currentProject || !selectedFile) return;
    setSaving(true);
    try {
      await api.writeProjectFile(currentProject.id, selectedFile, fileContent);
      setDirty(false);
      setPreviewNonce((n) => n + 1);
      await loadFiles(currentProject.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleRunBuildCheck = async () => {
    if (!currentProject) return;
    setErrorMsg(null);
    try {
      const { result } = await api.runProjectCheck(currentProject.id, 'build');
      setBuildResult(result);
      setActiveTab('logs');
      await onProjectsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Build check failed');
    }
  };

  const handleGenerateWebsite = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isGenerating) return;
    setErrorMsg(null);
    setIsGenerating(true);
    setSteps([]);
    setAgentSummary('');
    setBuildResult(null);

    let targetProjectId = currentProject?.id;
    try {
      if (!targetProjectId) {
        const { project } = await api.createProject({
          name: `site-${Date.now().toString().slice(-4)}`,
          description: prompt.trim().slice(0, 200),
          framework,
          kind: 'website',
        });
        targetProjectId = project.id;
        await onProjectsChanged();
        onSelectProject(project.id);
      }

      await runAgentStream(
        {
          prompt: prompt.trim(),
          flowType: 'website_builder',
          projectId: targetProjectId,
          createConversation: false,
        },
        {
          onStep: (step) => setSteps((prev) => [...prev, step]),
          onFilesChanged: (projId) => {
            void loadFiles(projId);
            setPreviewNonce((n) => n + 1);
          },
          onCompleted: async (_task, finalText) => {
            setAgentSummary(finalText);
            setIsGenerating(false);
            if (targetProjectId) {
              await loadFiles(targetProjectId);
              const { result } = await api.runProjectCheck(targetProjectId, 'build');
              setBuildResult(result);
              setPreviewNonce((n) => n + 1);
            }
            await onProjectsChanged();
          },
          onError: (err) => {
            setErrorMsg(err);
            setIsGenerating(false);
          },
        }
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Website generation failed');
      setIsGenerating(false);
    }
  };

  const hasIndexHtml = files.some((f) => f.path === 'index.html');

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      {/* Top Studio Controls */}
      <section className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={currentProject?.id || ''}
              onChange={(e) => onSelectProject(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm font-medium text-slate-900 dark:text-white"
              aria-label="Select website project"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.framework})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowNewModal((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunBuildCheck}
              disabled={!currentProject}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 text-cyan-500" />
              <span>Validate & Build</span>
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

        {showNewModal && (
          <form
            onSubmit={handleCreateProject}
            className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] grid grid-cols-1 sm:grid-cols-4 gap-3"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Project name (e.g., nordic-apparel)"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
              required
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
            />
            <select
              value={framework}
              onChange={(e) => setFramework(e.target.value as Project['framework'])}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
            >
              <option value="html-tailwind">HTML + Tailwind + JS</option>
              <option value="react-vite">React + Vite Source</option>
            </select>
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer"
            >
              Create Website Project
            </button>
          </form>
        )}

        {/* Website Requirements Prompt */}
        <form onSubmit={handleGenerateWebsite} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the website to build or revise (e.g., Create a modern e-commerce storefront for a minimalist clothing label)..."
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!prompt.trim() || isGenerating}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{isGenerating ? 'Building...' : 'Build Website'}</span>
          </button>
        </form>

        {errorMsg && (
          <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400">
            {errorMsg}
          </div>
        )}

        {buildResult && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              buildResult.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
            }`}
          >
            {buildResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
            <span>{buildResult.summary}</span>
          </div>
        )}

        {/* Real Workflow Stage Strip */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-mono text-slate-400">01</span>
            <span>{currentProject ? `Project: ${currentProject.name}` : '1. Project Setup'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-mono text-slate-400">02</span>
            <span>{isGenerating ? 'Generating files...' : `${files.filter((f) => f.type === 'file').length} file(s) ready`}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-mono text-slate-400">03</span>
            <span>{buildResult ? (buildResult.ok ? 'Build verified' : 'Build errors found') : 'Validation pending'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-mono text-slate-400">04</span>
            <span>{hasIndexHtml ? 'Preview available' : 'Awaiting index.html'}</span>
          </div>
        </div>
      </section>

      {/* Main Split Workspace: File Explorer + Code/Preview/Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4 min-h-[540px]">
        {/* File Explorer */}
        <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between">
            <span>Project Files</span>
            <span className="font-mono tabular-nums text-slate-400">
              {files.filter((f) => f.type === 'file').length}
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {files.filter((f) => f.type === 'file').length === 0 ? (
              <div className="p-3 text-xs text-slate-500 dark:text-slate-400">
                No files generated yet.
              </div>
            ) : (
              files
                .filter((f) => f.type === 'file')
                .map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => {
                      if (currentProject) {
                        void openFile(currentProject.id, file.path);
                        setActiveTab('code');
                      }
                    }}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer ${
                      selectedFile === file.path
                        ? 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-medium'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-mono">{file.path}</span>
                  </button>
                ))
            )}
          </div>
        </aside>

        {/* Right Workspace Panel */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col overflow-hidden">
          <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B1020]">
              {(['preview', 'code', 'logs'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                    activeTab === tab
                      ? 'bg-white dark:bg-[#172033] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab === 'logs' ? `Build & Agent Logs (${steps.length})` : tab}
                </button>
              ))}
            </div>

            {activeTab === 'preview' && hasIndexHtml && currentProject && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewMode('desktop')}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    previewMode === 'desktop' ? 'bg-indigo-600/15 text-indigo-500' : 'text-slate-400'
                  }`}
                  title="Desktop viewport"
                >
                  <Monitor className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('mobile')}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    previewMode === 'mobile' ? 'bg-indigo-600/15 text-indigo-500' : 'text-slate-400'
                  }`}
                  title="Mobile viewport"
                >
                  <Smartphone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewNonce((n) => n + 1)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  title="Reload preview"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <a
                  href={`/api/projects/${encodeURIComponent(currentProject.id)}/preview/index.html`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  title="Open preview in new tab"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            )}

            {activeTab === 'code' && selectedFile && (
              <button
                type="button"
                onClick={handleSaveFile}
                disabled={!dirty || saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : dirty ? 'Save Changes' : 'Saved'}</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-h-[460px] bg-slate-50 dark:bg-[#0B1020] flex flex-col">
            {activeTab === 'preview' && (
              <div className="flex-1 flex items-center justify-center p-4">
                {currentProject && hasIndexHtml ? (
                  <iframe
                    key={`${currentProject.id}_${previewNonce}`}
                    src={`/api/projects/${encodeURIComponent(currentProject.id)}/preview/index.html?v=${previewNonce}`}
                    title="Website Preview"
                    sandbox="allow-scripts allow-forms"
                    className={`bg-white rounded-lg border border-slate-200 dark:border-slate-800 h-[500px] transition-all ${
                      previewMode === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
                    }`}
                  />
                ) : (
                  <div className="text-center max-w-sm space-y-2 p-6">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      No index.html entry point yet
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Enter a prompt above to generate website files, or inspect the Code tab for non-HTML frameworks.
                    </p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'code' && (
              <div className="flex-1 flex flex-col">
                <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-500 dark:text-slate-400">
                  {selectedFile || 'Select a file from Project Files'}
                </div>
                <textarea
                  value={fileContent}
                  onChange={(e) => {
                    setFileContent(e.target.value);
                    setDirty(true);
                  }}
                  spellCheck={false}
                  className="flex-1 w-full p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed focus:outline-none resize-none"
                />
              </div>
            )}

            {activeTab === 'logs' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
                {agentSummary && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
                    <div className="font-semibold text-slate-900 dark:text-white mb-1">Agent Summary</div>
                    <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{agentSummary}</p>
                  </div>
                )}

                {buildResult && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-2">
                    <div className="font-semibold text-slate-900 dark:text-white">Verification Output</div>
                    <pre className="font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                      {buildResult.logs.join('\n')}
                    </pre>
                    {buildResult.errors.length > 0 && (
                      <pre className="font-mono text-[11px] text-rose-500 whitespace-pre-wrap">
                        {buildResult.errors.join('\n')}
                      </pre>
                    )}
                  </div>
                )}

                {steps.length > 0 && (
                  <div className="space-y-2">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">Execution Steps</div>
                    {steps.map((s) => (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]"
                      >
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {s.stepNumber}. {s.title}
                        </div>
                        <pre className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-pre-wrap break-words">
                          {s.detail}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
