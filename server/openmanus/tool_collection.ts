import type { ChartSpec } from '../../src/types/openmanus.ts';
import {
  listProjectFiles,
  readProjectFile,
  strReplaceProjectFile,
  writeProjectFile,
} from '../tools/filesystem.ts';
import { runSafeProjectCheck } from '../tools/command_runner.ts';

export interface ToolExecutionContext {
  projectId?: string;
  onChart?: (chart: ChartSpec) => void;
  onTerminated?: (summary: string, status: string) => void;
}

export function getOpenManusFunctionTools(hasProject: boolean) {
  const tools = [
    {
      type: 'function' as const,
      name: 'create_chart',
      description: 'Create a structured chart visualization (bar, line, or pie) to present quantitative analysis.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Chart title' },
          type: { type: 'string', enum: ['bar', 'line', 'pie'], description: 'Chart visualization type' },
          xLabel: { type: 'string', description: 'Optional X axis label' },
          yLabel: { type: 'string', description: 'Optional Y axis label' },
          data: {
            type: 'array',
            description: 'Array of data points with label and numeric value',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'number' },
              },
              required: ['label', 'value'],
            },
          },
        },
        required: ['title', 'type', 'data'],
      },
    },
    {
      type: 'function' as const,
      name: 'terminate',
      description: 'Call this when the task is complete to provide a concise final summary and status.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['success', 'partial', 'failed'] },
          summary: { type: 'string', description: 'Concise summary of actions completed and results verified.' },
        },
        required: ['status', 'summary'],
      },
    },
  ];

  if (!hasProject) {
    return tools;
  }

  return [
    {
      type: 'function' as const,
      name: 'list_workspace_files',
      description: 'List all files and directories inside the active project workspace.',
      parameters: {
        type: 'object',
        properties: {
          sub_dir: { type: 'string', description: 'Optional subdirectory path relative to workspace root.' },
        },
      },
    },
    {
      type: 'function' as const,
      name: 'str_replace_editor',
      description:
        'Create, view, or edit files in the active project workspace. Commands: view, create, str_replace.',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            enum: ['view', 'create', 'str_replace'],
            description: 'File operation to perform.',
          },
          path: {
            type: 'string',
            description: 'Relative file path inside the project workspace (e.g., index.html, src/app.js).',
          },
          file_text: {
            type: 'string',
            description: 'Full file content when command is create.',
          },
          old_str: {
            type: 'string',
            description: 'Exact existing string to replace when command is str_replace.',
          },
          new_str: {
            type: 'string',
            description: 'Replacement string when command is str_replace.',
          },
        },
        required: ['command', 'path'],
      },
    },
    {
      type: 'function' as const,
      name: 'run_project_check',
      description:
        'Run controlled syntax, HTML link, JSON, CSS, and test verification on the active project workspace.',
      parameters: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['validate', 'build', 'test', 'lint'],
            description: 'Verification mode to execute.',
          },
        },
        required: ['mode'],
      },
    },
    ...tools,
  ];
}

export async function executeOpenManusTool(
  name: string,
  rawArgs: unknown,
  ctx: ToolExecutionContext
): Promise<Record<string, unknown>> {
  const args = (typeof rawArgs === 'string' ? JSON.parse(rawArgs) : rawArgs ?? {}) as Record<string, unknown>;

  if (name === 'list_workspace_files') {
    if (!ctx.projectId) {
      return { ok: false, error: 'No active project selected for workspace file listing.' };
    }
    const subDir = typeof args.sub_dir === 'string' ? args.sub_dir : '';
    const files = listProjectFiles(ctx.projectId, subDir);
    return {
      ok: true,
      count: files.length,
      files: files.map((f) => ({ path: f.path, type: f.type, size: f.size })),
    };
  }

  if (name === 'str_replace_editor') {
    if (!ctx.projectId) {
      return { ok: false, error: 'No active project selected for file editing.' };
    }
    const command = String(args.command || '');
    const filePath = String(args.path || '');

    if (command === 'view') {
      const data = readProjectFile(ctx.projectId, filePath);
      return { ok: true, path: data.path, size: data.size, content: data.content };
    }
    if (command === 'create') {
      const text = typeof args.file_text === 'string' ? args.file_text : '';
      const written = writeProjectFile(ctx.projectId, filePath, text);
      return { ok: true, action: 'created', path: written.path, size: written.size };
    }
    if (command === 'str_replace') {
      const oldStr = typeof args.old_str === 'string' ? args.old_str : '';
      const newStr = typeof args.new_str === 'string' ? args.new_str : '';
      const res = strReplaceProjectFile(ctx.projectId, filePath, oldStr, newStr);
      return { ok: true, action: 'replaced', ...res };
    }
    return { ok: false, error: `Unsupported str_replace_editor command: ${command}` };
  }

  if (name === 'run_project_check') {
    if (!ctx.projectId) {
      return { ok: false, error: 'No active project selected for verification.' };
    }
    const mode = (['validate', 'build', 'test', 'lint'].includes(String(args.mode))
      ? String(args.mode)
      : 'validate') as 'validate' | 'build' | 'test' | 'lint';
    const result = await runSafeProjectCheck(ctx.projectId, mode);
    return { ...result };
  }

  if (name === 'create_chart') {
    const chart: ChartSpec = {
      title: String(args.title || 'Analysis Chart'),
      type: (['bar', 'line', 'pie'].includes(String(args.type)) ? String(args.type) : 'bar') as ChartSpec['type'],
      xLabel: typeof args.xLabel === 'string' ? args.xLabel : undefined,
      yLabel: typeof args.yLabel === 'string' ? args.yLabel : undefined,
      data: Array.isArray(args.data)
        ? args.data
            .map((d) => ({
              label: String((d as { label?: unknown })?.label ?? ''),
              value: Number((d as { value?: unknown })?.value ?? 0),
            }))
            .filter((d) => d.label && !Number.isNaN(d.value))
        : [],
    };
    ctx.onChart?.(chart);
    return { ok: true, rendered: true, title: chart.title, points: chart.data.length };
  }

  if (name === 'terminate') {
    const status = String(args.status || 'success');
    const summary = String(args.summary || 'Task completed.');
    ctx.onTerminated?.(summary, status);
    return { ok: true, terminated: true, status, summary };
  }

  return { ok: false, error: `Unknown tool: ${name}` };
}
