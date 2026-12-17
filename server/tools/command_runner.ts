import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { store } from '../db/store.ts';
import { listProjectFiles, readProjectFile } from './filesystem.ts';
import { assertRealPathInsideBase, resolveSafeWorkspacePath } from '../security.ts';

const execFileAsync = promisify(execFile);

function getMinimalChildEnv(): Record<string, string> {
  return {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    NODE_ENV: 'test',
    NODE_OPTIONS: '',
  };
}

export interface ProjectCheckResult {
  ok: boolean;
  mode: 'validate' | 'build' | 'test' | 'lint';
  summary: string;
  logs: string[];
  errors: string[];
  checkedFiles: number;
  durationMs: number;
}

/**
 * Runs controlled, allowlisted validation and build/syntax checks inside a sandboxed project directory.
 * Never invokes a shell (`shell: false`) or arbitrary user command strings.
 */
export async function runSafeProjectCheck(
  projectId: string,
  mode: 'validate' | 'build' | 'test' | 'lint' = 'validate'
): Promise<ProjectCheckResult> {
  const start = Date.now();
  const baseDir = store.getProjectDir(projectId);
  const entries = listProjectFiles(projectId).filter((f) => f.type === 'file');
  const logs: string[] = [];
  const errors: string[] = [];

  if (entries.length === 0) {
    return {
      ok: false,
      mode,
      summary: 'No files found in project workspace.',
      logs: ['Workspace is empty.'],
      errors: ['No source files to validate or build.'],
      checkedFiles: 0,
      durationMs: Date.now() - start,
    };
  }

  logs.push(`Scanning ${entries.length} project file(s) in ${mode} mode...`);

  const fileSet = new Set(entries.map((e) => e.path));

  const realBaseDir = fs.realpathSync(baseDir);

  for (const entry of entries) {
    const safePath = resolveSafeWorkspacePath(baseDir, entry.path);
    assertRealPathInsideBase(baseDir, safePath);
    const ext = entry.extension;

    // 1. Validate JSON syntax
    if (ext === 'json') {
      try {
        const raw = fs.readFileSync(safePath, 'utf-8');
        JSON.parse(raw);
        logs.push(`JSON valid: ${entry.path}`);
      } catch (err) {
        errors.push(`Invalid JSON in ${entry.path}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 2. Validate JavaScript syntax using Node --check (safe, no code execution)
    if (ext === 'js' || ext === 'mjs' || ext === 'cjs') {
      try {
        await execFileAsync('node', ['--check', safePath], {
          cwd: realBaseDir,
          env: getMinimalChildEnv(),
          timeout: 8000,
          maxBuffer: 256 * 1024,
        });
        logs.push(`JS syntax OK: ${entry.path}`);
      } catch (err: unknown) {
        const stderr = (err as { stderr?: string })?.stderr || (err instanceof Error ? err.message : String(err));
        errors.push(`JS syntax error in ${entry.path}: ${stderr.trim()}`);
      }
    }

    // 3. Validate HTML structure and local asset references
    if (ext === 'html') {
      try {
        const { content } = readProjectFile(projectId, entry.path);
        if (!/<html[\s>]/i.test(content) || !/<body[\s>]/i.test(content)) {
          errors.push(`HTML warning in ${entry.path}: missing <html> or <body> structure.`);
        }
        const localRefs = [...content.matchAll(/(?:src|href)=["']([^"']+)["']/gi)].map((m) => m[1]);
        for (const ref of localRefs) {
          if (
            ref.startsWith('http://') ||
            ref.startsWith('https://') ||
            ref.startsWith('//') ||
            ref.startsWith('#') ||
            ref.startsWith('data:') ||
            ref.startsWith('mailto:')
          ) {
            continue;
          }
          const resolvedRel = path.posix.normalize(
            path.posix.join(path.posix.dirname(entry.path === 'index.html' ? '.' : entry.path), ref.split('?')[0])
          ).replace(/^\.\//, '');
          if (resolvedRel && !fileSet.has(resolvedRel)) {
            errors.push(`Broken local reference in ${entry.path}: "${ref}" not found in project.`);
          }
        }
        logs.push(`HTML verified: ${entry.path}`);
      } catch (err) {
        errors.push(`Could not read ${entry.path}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 4. Validate CSS basic brace balance
    if (ext === 'css') {
      try {
        const { content } = readProjectFile(projectId, entry.path);
        const opens = (content.match(/\{/g) || []).length;
        const closes = (content.match(/\}/g) || []).length;
        if (opens !== closes) {
          errors.push(`CSS brace mismatch in ${entry.path}: ${opens} '{' vs ${closes} '}'`);
        } else {
          logs.push(`CSS syntax OK: ${entry.path}`);
        }
      } catch (err) {
        errors.push(`Could not read ${entry.path}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 5. Python syntax compile check if python3 is present
    if (ext === 'py') {
      try {
        await execFileAsync('python3', ['-m', 'py_compile', safePath], {
          cwd: realBaseDir,
          env: getMinimalChildEnv(),
          timeout: 8000,
          maxBuffer: 256 * 1024,
        });
        logs.push(`Python syntax OK: ${entry.path}`);
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === 'ENOENT') {
          logs.push(`Python check skipped for ${entry.path} (python3 binary unavailable in Node runtime).`);
        } else {
          const stderr = (err as { stderr?: string })?.stderr || (err instanceof Error ? err.message : String(err));
          errors.push(`Python syntax error in ${entry.path}: ${stderr.trim()}`);
        }
      }
    }
  }

  // Run lightweight JS test files under Node permission confinement and stripped env
  if (mode === 'test') {
    const testFiles = entries.filter((e) => e.path.endsWith('.test.js') || e.path.endsWith('.test.mjs'));
    if (testFiles.length === 0) {
      logs.push('No *.test.js or *.test.mjs files found in project workspace.');
    } else {
      for (const tf of testFiles) {
        const safeTestPath = resolveSafeWorkspacePath(baseDir, tf.path);
        assertRealPathInsideBase(baseDir, safeTestPath);
        const realTestPath = fs.realpathSync(safeTestPath);
        try {
          const { stdout } = await execFileAsync(
            'node',
            [
              '--permission',
              `--allow-fs-read=${realBaseDir}`,
              `--allow-fs-write=${realBaseDir}`,
              realTestPath,
            ],
            {
              cwd: realBaseDir,
              env: getMinimalChildEnv(),
              timeout: 15000,
              maxBuffer: 512 * 1024,
            }
          );
          logs.push(`Tests passed (${tf.path}):\n${stdout.trim()}`);
        } catch (err: unknown) {
          const out = err as { stdout?: string; stderr?: string };
          errors.push(`Test failure in ${tf.path}: ${(out?.stderr || out?.stdout || String(err)).trim()}`);
        }
      }
    }
  }

  const ok = errors.length === 0;
  const summary = ok
    ? `${mode.toUpperCase()} passed across ${entries.length} file(s) with 0 errors.`
    : `${mode.toUpperCase()} found ${errors.length} issue(s) across ${entries.length} file(s).`;

  await store.updateProject(projectId, {
    lastBuildStatus: ok ? 'success' : 'failed',
    lastBuildOutput: [...logs, ...errors].join('\n'),
  });

  return {
    ok,
    mode,
    summary,
    logs,
    errors,
    checkedFiles: entries.length,
    durationMs: Date.now() - start,
  };
}
