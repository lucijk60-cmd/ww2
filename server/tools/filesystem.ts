import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import type { ProjectFileEntry } from '../../src/types/openmanus.ts';
import { store } from '../db/store.ts';
import { assertRealPathInsideBase, resolveSafeDirectoryPath, resolveSafeWorkspacePath } from '../security.ts';

const IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', '.next']);
const FORBIDDEN_WRITE_EXTENSIONS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.bin', '.msi', '.dmg', '.app',
  '.bat', '.cmd', '.ps1', '.vbs', '.scr', '.com', '.pif',
]);
const MAX_READ_BYTES = 512 * 1024; // 512 KB per read
const MAX_WRITE_BYTES = 2 * 1024 * 1024; // 2 MB per file
const MAX_FILES_PER_PROJECT = 200;

export function listProjectFiles(projectId: string, subDir = ''): ProjectFileEntry[] {
  const baseDir = store.getProjectDir(projectId);
  const targetDir = resolveSafeDirectoryPath(baseDir, subDir);
  if (!fs.existsSync(targetDir)) return [];

  const results: ProjectFileEntry[] = [];

  function walk(currentDir: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.env')) {
        continue;
      }
      const fullPath = path.join(currentDir, entry.name);
      const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      const stats = fs.statSync(fullPath);

      if (entry.isDirectory()) {
        results.push({
          path: relPath,
          name: entry.name,
          type: 'directory',
          size: 0,
          modifiedAt: stats.mtime.toISOString(),
          extension: '',
        });
        walk(fullPath);
      } else if (entry.isFile()) {
        results.push({
          path: relPath,
          name: entry.name,
          type: 'file',
          size: stats.size,
          modifiedAt: stats.mtime.toISOString(),
          extension: path.extname(entry.name).replace(/^\./, '').toLowerCase(),
        });
      }
    }
  }

  walk(targetDir);
  return results.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    return a.path.localeCompare(b.path);
  });
}

export function readProjectFile(projectId: string, relPath: string): { path: string; content: string; size: number; modifiedAt: string } {
  const baseDir = store.getProjectDir(projectId);
  const safePath = resolveSafeWorkspacePath(baseDir, relPath);
  assertRealPathInsideBase(baseDir, safePath);
  if (!fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
    throw new Error(`File not found: ${relPath}`);
  }
  const stats = fs.statSync(safePath);
  if (stats.size > MAX_READ_BYTES) {
    throw new Error(`File exceeds ${MAX_READ_BYTES / 1024} KB preview limit.`);
  }
  const content = fs.readFileSync(safePath, 'utf-8');
  return {
    path: relPath.replace(/\\/g, '/').replace(/^\/+/, ''),
    content,
    size: stats.size,
    modifiedAt: stats.mtime.toISOString(),
  };
}

export function readProjectFileBinary(projectId: string, relPath: string): { buffer: Buffer; filename: string } {
  const baseDir = store.getProjectDir(projectId);
  const safePath = resolveSafeWorkspacePath(baseDir, relPath);
  assertRealPathInsideBase(baseDir, safePath);
  if (!fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
    throw new Error(`File not found: ${relPath}`);
  }
  return {
    buffer: fs.readFileSync(safePath),
    filename: path.basename(safePath),
  };
}

export function writeProjectFile(projectId: string, relPath: string, content: string): { path: string; size: number } {
  if (Buffer.byteLength(content, 'utf-8') > MAX_WRITE_BYTES) {
    throw new Error('File exceeds maximum allowed size of 2 MB.');
  }
  const baseDir = store.getProjectDir(projectId);
  const safePath = resolveSafeWorkspacePath(baseDir, relPath);
  const ext = path.extname(safePath).toLowerCase();
  if (FORBIDDEN_WRITE_EXTENSIONS.has(ext)) {
    throw new Error(`Uploading or writing executable binary files (${ext}) is not allowed.`);
  }
  assertRealPathInsideBase(baseDir, safePath);
  if (!fs.existsSync(safePath)) {
    const existingCount = listProjectFiles(projectId).filter((f) => f.type === 'file').length;
    if (existingCount >= MAX_FILES_PER_PROJECT) {
      throw new Error(`Project file limit reached (max ${MAX_FILES_PER_PROJECT} files).`);
    }
  }
  fs.mkdirSync(path.dirname(safePath), { recursive: true });
  fs.writeFileSync(safePath, content, 'utf-8');
  const stats = fs.statSync(safePath);
  return {
    path: path.relative(baseDir, safePath).replace(/\\/g, '/'),
    size: stats.size,
  };
}

export function createProjectDirectory(projectId: string, relPath: string): { path: string } {
  const baseDir = store.getProjectDir(projectId);
  const safePath = resolveSafeWorkspacePath(baseDir, relPath);
  assertRealPathInsideBase(baseDir, safePath);
  fs.mkdirSync(safePath, { recursive: true });
  return { path: path.relative(baseDir, safePath).replace(/\\/g, '/') };
}

export function strReplaceProjectFile(
  projectId: string,
  relPath: string,
  oldStr: string,
  newStr: string
): { path: string; replaced: boolean; message: string } {
  const baseDir = store.getProjectDir(projectId);
  const safePath = resolveSafeWorkspacePath(baseDir, relPath);
  assertRealPathInsideBase(baseDir, safePath);
  if (!fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
    throw new Error(`File not found: ${relPath}`);
  }
  const current = fs.readFileSync(safePath, 'utf-8');
  const occurrences = current.split(oldStr).length - 1;
  if (occurrences === 0) {
    throw new Error(`Target string not found in ${relPath}.`);
  }
  if (occurrences > 1) {
    throw new Error(`Multiple occurrences (${occurrences}) found in ${relPath}. Provide more surrounding context.`);
  }
  const updated = current.replace(oldStr, newStr);
  fs.writeFileSync(safePath, updated, 'utf-8');
  return {
    path: path.relative(baseDir, safePath).replace(/\\/g, '/'),
    replaced: true,
    message: `Updated ${relPath} cleanly.`,
  };
}

export function deleteProjectEntry(projectId: string, relPath: string): void {
  const baseDir = store.getProjectDir(projectId);
  const safePath = resolveSafeWorkspacePath(baseDir, relPath);
  assertRealPathInsideBase(baseDir, safePath);
  if (!fs.existsSync(safePath)) {
    throw new Error(`Path not found: ${relPath}`);
  }
  const stats = fs.statSync(safePath);
  if (stats.isDirectory()) {
    fs.rmSync(safePath, { recursive: true, force: true });
  } else {
    fs.unlinkSync(safePath);
  }
}

export function searchProjectFiles(
  projectId: string,
  query: string
): Array<{ path: string; matches: Array<{ line: number; text: string }> }> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const files = listProjectFiles(projectId).filter((f) => f.type === 'file' && f.size <= MAX_READ_BYTES);
  const results: Array<{ path: string; matches: Array<{ line: number; text: string }> }> = [];

  for (const file of files) {
    const matches: Array<{ line: number; text: string }> = [];
    if (file.path.toLowerCase().includes(q)) {
      matches.push({ line: 0, text: `Filename match: ${file.path}` });
    }
    try {
      const { content } = readProjectFile(projectId, file.path);
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(q)) {
          matches.push({ line: i + 1, text: lines[i].trim().slice(0, 140) });
          if (matches.length >= 8) break;
        }
      }
    } catch {
      // Ignore unreadable/binary files
    }
    if (matches.length > 0) {
      results.push({ path: file.path, matches });
    }
  }
  return results;
}

export async function exportProjectAsZip(projectId: string): Promise<Buffer> {
  const baseDir = store.getProjectDir(projectId);
  const zip = new JSZip();
  const files = listProjectFiles(projectId).filter((f) => f.type === 'file');

  for (const f of files) {
    const safePath = resolveSafeWorkspacePath(baseDir, f.path);
    assertRealPathInsideBase(baseDir, safePath);
    zip.file(f.path, fs.readFileSync(safePath));
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
