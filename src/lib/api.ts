import type {
  A2AAgentCard,
  AgentFlowType,
  AgentTask,
  BrowserRuntimeStatus,
  ChartSpec,
  ChatMessage,
  CitationSource,
  Conversation,
  HealthResponse,
  McpToolInfo,
  NotificationItem,
  Project,
  ProjectFileEntry,
  ProviderStatus,
  TaskStep,
  WorkspaceSettings,
} from '../types/openmanus';

let memoryAccessKey = '';

export function setWorkspaceAccessKey(key: string): void {
  memoryAccessKey = key.trim();
}

export function clearWorkspaceAccessKey(): void {
  memoryAccessKey = '';
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function getAuthHeaders(): Record<string, string> {
  return memoryAccessKey ? { Authorization: `Bearer ${memoryAccessKey}` } : {};
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError((data as { error?: string }).error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  getAuthStatus: () => requestJson<{ required: boolean }>('/api/auth/status'),
  verifyAccessKey: (accessKey: string) =>
    requestJson<{ ok: boolean; required: boolean }>('/api/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ accessKey }),
    }),
  getHealth: () => requestJson<HealthResponse>('/api/health'),
  getConfig: () => requestJson<{ settings: WorkspaceSettings }>('/api/config'),
  updateConfig: (patch: Partial<WorkspaceSettings>) =>
    requestJson<{ settings: WorkspaceSettings }>('/api/config', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  getDashboard: () =>
    requestJson<{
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
      geminiConfigured: boolean;
      recentProjects: Project[];
      recentTasks: AgentTask[];
      notifications: NotificationItem[];
    }>('/api/dashboard'),

  getProviders: () =>
    requestJson<{ providers: ProviderStatus[]; settings: WorkspaceSettings }>('/api/providers'),
  testProvider: (providerId: string, modelId: string) =>
    requestJson<{ ok: boolean; latencyMs: number; message: string; model: string }>('/api/providers/test', {
      method: 'POST',
      body: JSON.stringify({ providerId, modelId }),
    }),

  getMcpA2a: () => requestJson<{ mcpTools: McpToolInfo[]; a2aCard: A2AAgentCard }>('/api/mcp-a2a'),

  getNotifications: () => requestJson<{ notifications: NotificationItem[] }>('/api/notifications'),
  markNotificationsRead: () => requestJson<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' }),

  listProjects: () => requestJson<{ projects: Project[] }>('/api/projects'),
  createProject: (payload: {
    name: string;
    description: string;
    framework: Project['framework'];
    kind: Project['kind'];
  }) =>
    requestJson<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProject: (id: string, patch: Partial<Project>) =>
    requestJson<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteProject: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listProjectFiles: (projectId: string, dir = '') =>
    requestJson<{ files: ProjectFileEntry[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/files?dir=${encodeURIComponent(dir)}`
    ),
  readProjectFile: (projectId: string, filePath: string) =>
    requestJson<{ file: { path: string; content: string; size: number; modifiedAt: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`
    ),
  writeProjectFile: (projectId: string, filePath: string, content: string) =>
    requestJson<{ file: { path: string; size: number } }>(
      `/api/projects/${encodeURIComponent(projectId)}/file`,
      {
        method: 'PUT',
        body: JSON.stringify({ path: filePath, content }),
      }
    ),
  createDirectory: (projectId: string, dirPath: string) =>
    requestJson<{ directory: { path: string } }>(`/api/projects/${encodeURIComponent(projectId)}/mkdir`, {
      method: 'POST',
      body: JSON.stringify({ path: dirPath }),
    }),
  deleteProjectFile: (projectId: string, filePath: string) =>
    requestJson<{ ok: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`,
      { method: 'DELETE' }
    ),
  searchProjectFiles: (projectId: string, q: string) =>
    requestJson<{ results: Array<{ path: string; matches: Array<{ line: number; text: string }> }> }>(
      `/api/projects/${encodeURIComponent(projectId)}/search?q=${encodeURIComponent(q)}`
    ),
  runProjectCheck: (projectId: string, mode: 'validate' | 'build' | 'test' | 'lint') =>
    requestJson<{
      result: {
        ok: boolean;
        mode: string;
        summary: string;
        logs: string[];
        errors: string[];
        checkedFiles: number;
        durationMs: number;
      };
    }>(`/api/projects/${encodeURIComponent(projectId)}/check`, {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  listConversations: () => requestJson<{ conversations: Conversation[] }>('/api/conversations'),
  createConversation: (payload: { title: string; projectId?: string; flowType?: AgentFlowType }) =>
    requestJson<{ conversation: Conversation }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteConversation: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listMessages: (conversationId: string) =>
    requestJson<{ messages: ChatMessage[] }>(`/api/conversations/${encodeURIComponent(conversationId)}/messages`),

  listTasks: (status = 'all') =>
    requestJson<{ tasks: AgentTask[] }>(`/api/tasks?status=${encodeURIComponent(status)}`),
  cancelTask: (id: string) =>
    requestJson<{ ok: boolean; task: AgentTask }>(`/api/tasks/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    }),
  deleteTask: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getBrowserStatus: () => requestJson<BrowserRuntimeStatus>('/api/browser/status'),
  inspectUrl: (url: string) =>
    requestJson<{ inspection: BrowserRuntimeStatus['lastInspection']; status: BrowserRuntimeStatus }>(
      '/api/browser/inspect',
      {
        method: 'POST',
        body: JSON.stringify({ url }),
      }
    ),
  triggerBrowserAction: (action: string, target?: string, confirmed?: boolean) =>
    requestJson<{ ok: boolean }>('/api/browser/action', {
      method: 'POST',
      body: JSON.stringify({ action, target, confirmed }),
    }),

  clearHistory: () => requestJson<{ ok: boolean }>('/api/data/clear-history', { method: 'POST' }),
};

export interface StreamHandlers {
  onConversation?: (conversationId: string) => void;
  onTaskCreated?: (task: AgentTask) => void;
  onStep?: (step: TaskStep) => void;
  onDelta?: (text: string) => void;
  onChart?: (chart: ChartSpec) => void;
  onSources?: (sources: CitationSource[]) => void;
  onFilesChanged?: (projectId: string) => void;
  onCompleted?: (task: AgentTask, finalText: string) => void;
  onCancelled?: (task: AgentTask) => void;
  onError?: (error: string, task?: AgentTask) => void;
}

export async function runAgentStream(
  payload: {
    prompt: string;
    flowType: AgentFlowType;
    projectId?: string;
    conversationId?: string;
    createConversation?: boolean;
    attachmentsSummary?: string;
    attachments?: Array<{ name: string; size: number; mimeType: string }>;
  },
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch('/api/agent/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok || !res.body) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error((errJson as { error?: string }).error || `Stream failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      const line = chunk.trim();
      if (!line.startsWith('data:')) continue;
      const rawJson = line.slice(5).trim();
      if (!rawJson) continue;

      try {
        const ev = JSON.parse(rawJson) as Record<string, unknown>;
        switch (ev.type) {
          case 'conversation':
            handlers.onConversation?.(String(ev.conversationId));
            break;
          case 'task_created':
            handlers.onTaskCreated?.(ev.task as AgentTask);
            break;
          case 'step':
            handlers.onStep?.(ev.step as TaskStep);
            break;
          case 'delta':
            handlers.onDelta?.(String(ev.text || ''));
            break;
          case 'chart':
            handlers.onChart?.(ev.chart as ChartSpec);
            break;
          case 'sources':
            handlers.onSources?.(ev.sources as CitationSource[]);
            break;
          case 'files_changed':
            handlers.onFilesChanged?.(String(ev.projectId));
            break;
          case 'completed':
            handlers.onCompleted?.(ev.task as AgentTask, String(ev.finalText || ''));
            break;
          case 'cancelled':
            handlers.onCancelled?.(ev.task as AgentTask);
            break;
          case 'error':
            handlers.onError?.(String(ev.error || 'Agent execution error'), ev.task as AgentTask | undefined);
            break;
        }
      } catch {
        // Ignore malformed partial SSE line
      }
    }
  }
}
