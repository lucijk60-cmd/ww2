import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Download,
  FileCode2,
  FilePlus,
  Folder,
  FolderPlus,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Project, ProjectFileEntry } from '../types/openmanus';
import { formatBytes, formatTimestamp } from './StatusLabel';

interface FileManagerViewProps {
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
}

export function FileManagerView({ projects, activeProjectId, onSelectProject }: FileManagerViewProps) {
  const [files, setFiles] = useState<ProjectFileEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ path: string; matches: Array<{ line: number; text: string }> }> | null>(null);

  const [selectedPath, setSelectedPath] = useState('');
  const [content, setContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [newFilePath, setNewFilePath] = useState('');
  const [newDirPath, setNewDirPath] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);
  const [showNewDir, setShowNewDir] = useState(false);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const uploadRef = useRef<HTMLInputElement | null>(null);
  const currentProject = projects.find((p) => p.id === activeProjectId) || projects[0];

  const loadFiles = async (projId: string) => {
    setErrorMsg(null);
    try {
      const { files: list } = await api.listProjectFiles(projId);
      setFiles(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to list files');
    }
  };

  useEffect(() => {
    if (currentProject) {
      setSelectedPath('');
      setContent('');
      setDirty(false);
      setSearchResults(null);
      void loadFiles(currentProject.id);
    }
  }, [currentProject?.id]);

  const openFile = async (filePath: string) => {
    if (!currentProject) return;
    setErrorMsg(null);
    try {
      const { file } = await api.readProjectFile(currentProject.id, filePath);
      setSelectedPath(file.path);
      setContent(file.content);
      setDirty(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to open file');
    }
  };

  const handleSave = async () => {
    if (!currentProject || !selectedPath) return;
    setSaving(true);
    try {
      await api.writeProjectFile(currentProject.id, selectedPath, content);
      setDirty(false);
      await loadFiles(currentProject.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save file');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFile = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentProject || !newFilePath.trim()) return;
    try {
      await api.writeProjectFile(currentProject.id, newFilePath.trim(), '');
      const created = newFilePath.trim();
      setNewFilePath('');
      setShowNewFile(false);
      await loadFiles(currentProject.id);
      await openFile(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create file');
    }
  };

  const handleCreateDir = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentProject || !newDirPath.trim()) return;
    try {
      await api.createDirectory(currentProject.id, newDirPath.trim());
      setNewDirPath('');
      setShowNewDir(false);
      await loadFiles(currentProject.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create folder');
    }
  };

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!currentProject || !e.target.files) return;
    setErrorMsg(null);
    const binaryExts = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'zip', 'exe', 'wasm', 'ico']);
    for (const file of Array.from(e.target.files)) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (binaryExts.has(ext)) {
        setErrorMsg(`Binary file "${file.name}" cannot be edited as UTF-8 text in the sandbox editor.`);
        continue;
      }
      if (file.size > 1_500_000) {
        setErrorMsg(`File "${file.name}" exceeds 1.5 MB upload limit.`);
        continue;
      }
      const text = await file.text();
      await api.writeProjectFile(currentProject.id, file.name, text);
    }
    e.target.value = '';
    await loadFiles(currentProject.id);
  };

  const handleDelete = async (pathToDelete: string) => {
    if (!currentProject) return;
    try {
      await api.deleteProjectFile(currentProject.id, pathToDelete);
      if (selectedPath === pathToDelete) {
        setSelectedPath('');
        setContent('');
        setDirty(false);
      }
      setConfirmDeletePath(null);
      await loadFiles(currentProject.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentProject) return;
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const { results } = await api.searchProjectFiles(currentProject.id, searchQuery.trim());
    setSearchResults(results);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      {/* Top Bar */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={currentProject?.id || ''}
            onChange={(e) => onSelectProject(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm font-medium"
            aria-label="Select project folder"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setShowNewFile((v) => !v);
              setShowNewDir(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" />
            <span>New File</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowNewDir((v) => !v);
              setShowNewFile(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>New Folder</span>
          </button>

          <input ref={uploadRef} type="file" multiple onChange={handleUpload} className="hidden" />
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload</span>
          </button>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (!e.target.value.trim()) setSearchResults(null);
            }}
            placeholder="Search files & contents..."
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-xs w-48 sm:w-64"
          />
          <button
            type="submit"
            className="p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer"
            aria-label="Search files"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        </form>
      </section>

      {showNewFile && (
        <form onSubmit={handleCreateFile} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex gap-2">
          <input
            type="text"
            value={newFilePath}
            onChange={(e) => setNewFilePath(e.target.value)}
            placeholder="Relative file path (e.g., src/utils.js)"
            className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-xs font-mono"
            required
          />
          <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium cursor-pointer">
            Create File
          </button>
        </form>
      )}

      {showNewDir && (
        <form onSubmit={handleCreateDir} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex gap-2">
          <input
            type="text"
            value={newDirPath}
            onChange={(e) => setNewDirPath(e.target.value)}
            placeholder="Relative folder path (e.g., src/components)"
            className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-xs font-mono"
            required
          />
          <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium cursor-pointer">
            Create Folder
          </button>
        </form>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      {searchResults && (
        <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Search Results ({searchResults.length} files)</span>
            <button type="button" onClick={() => setSearchResults(null)} className="text-indigo-500 hover:underline cursor-pointer">
              Clear
            </button>
          </div>
          {searchResults.length === 0 ? (
            <p className="text-slate-500">No matches found.</p>
          ) : (
            searchResults.map((res) => (
              <div key={res.path} className="p-2 rounded border border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => openFile(res.path)}
                  className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  {res.path}
                </button>
                {res.matches.map((m, i) => (
                  <div key={i} className="text-slate-500 font-mono text-[11px] truncate">
                    {m.line > 0 ? `L${m.line}: ` : ''}{m.text}
                  </div>
                ))}
              </div>
            ))
          )}
        </section>
      )}

      {/* Split Table + Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-4">
        {/* File List Table */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-3 py-2.5 font-medium text-right">Size</th>
                  <th className="px-3 py-2.5 font-medium">Modified</th>
                  <th className="px-3 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {files.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      This project workspace is empty.
                    </td>
                  </tr>
                ) : (
                  files.map((entry) => (
                    <tr
                      key={entry.path}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        selectedPath === entry.path ? 'bg-indigo-600/10' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5 font-mono">
                        {entry.type === 'directory' ? (
                          <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                            <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span>{entry.path}/</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openFile(entry.path)}
                            className="inline-flex items-center gap-2 text-slate-900 dark:text-slate-100 hover:text-indigo-500 cursor-pointer text-left"
                          >
                            <FileCode2 className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                            <span>{entry.path}</span>
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {entry.type === 'directory' ? '—' : formatBytes(entry.size)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestamp(entry.modifiedAt)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {entry.type === 'file' && currentProject && (
                            <a
                              href={`/api/projects/${encodeURIComponent(currentProject.id)}/download?path=${encodeURIComponent(entry.path)}`}
                              className="p-1 text-slate-400 hover:text-indigo-500"
                              title="Download file"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {confirmDeletePath === entry.path ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(entry.path)}
                                className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePath(null)}
                                className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] cursor-pointer"
                              >
                                No
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePath(entry.path)}
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* File Editor */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col overflow-hidden min-h-[440px]">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-xs font-mono truncate text-slate-700 dark:text-slate-300">
              {selectedPath || 'Select a file to inspect or edit'}
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={!selectedPath || !dirty || saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : dirty ? 'Save' : 'Saved'}</span>
            </button>
          </div>
          <textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setDirty(true);
            }}
            disabled={!selectedPath}
            spellCheck={false}
            placeholder="Select a file from the left table to view or edit its contents."
            className="flex-1 w-full p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed focus:outline-none resize-none"
          />
          <div className="px-4 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>{selectedPath ? `${content.split(/\r?\n/).length} lines` : 'No file active'}</span>
            <span>{selectedPath ? `${content.length.toLocaleString()} chars` : ''}</span>
          </div>
        </section>
      </div>
    </div>
  );
}
