export type ThemeMode = 'dark' | 'light';

export type NavSection =
  | 'dashboard'
  | 'assistant'
  | 'website-builder'
  | 'software-dev'
  | 'browser'
  | 'projects'
  | 'files'
  | 'tasks'
  | 'providers'
  | 'settings'
  | 'docs';

export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export type AgentFlowType =
  | 'manus_general'
  | 'website_builder'
  | 'software_developer'
  | 'data_analysis';

export interface Project {
  id: string;
  name: string;
  description: string;
  framework: 'html-tailwind' | 'react-vite' | 'node-express' | 'python-fastapi' | 'typescript-lib';
  kind: 'website' | 'software' | 'general';
  createdAt: string;
  updatedAt: string;
  lastBuildStatus?: 'idle' | 'success' | 'failed';
  lastBuildOutput?: string;
}

export interface ProjectFileEntry {
  path: string;
  name: string;
  type: 'file' | 'directory';
  size: number;
  modifiedAt: string;
  extension: string;
}

export interface TaskStep {
  id: string;
  stepNumber: number;
  type: 'thought' | 'tool_call' | 'tool_result' | 'output' | 'error' | 'status';
  title: string;
  detail: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  timestamp: string;
}

export interface AgentTask {
  id: string;
  title: string;
  prompt: string;
  flowType: AgentFlowType;
  projectId?: string;
  conversationId?: string;
  model: string;
  provider: string;
  status: TaskStatus;
  createdAt: string;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  summary?: string;
  error?: string;
  steps: TaskStep[];
}

export interface CitationSource {
  url: string;
  title?: string;
}

export interface ChartSpec {
  title: string;
  type: 'bar' | 'line' | 'pie';
  xLabel?: string;
  yLabel?: string;
  data: Array<{ label: string; value: number }>;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  taskId?: string;
  steps?: TaskStep[];
  sources?: CitationSource[];
  charts?: ChartSpec[];
  attachments?: Array<{ name: string; size: number; mimeType: string }>;
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  projectId?: string;
  flowType: AgentFlowType;
  createdAt: string;
  updatedAt: string;
  lastInteractionId?: string;
}

export interface ProviderModelInfo {
  id: string;
  label: string;
  tier: 'standard' | 'pro' | 'lite';
  supportsTools: boolean;
  supportsGrounding: boolean;
}

export interface ProviderStatus {
  id: 'gemini' | 'groq' | 'openai' | 'ollama';
  name: string;
  configured: boolean;
  envHint: string;
  status: 'ready' | 'unconfigured' | 'error';
  message: string;
  models: ProviderModelInfo[];
}

export interface WorkspaceSettings {
  theme: ThemeMode;
  activeProvider: 'gemini' | 'groq' | 'openai' | 'ollama';
  activeModel: string;
  thinkingLevel: 'low' | 'medium' | 'high';
  maxAgentSteps: number;
  enableSearchGrounding: boolean;
  enableUrlContext: boolean;
  requireBrowserActionConfirm: boolean;
  workspaceName: string;
  defaultFramework: Project['framework'];
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  level: 'info' | 'success' | 'warning' | 'error';
  createdAt: string;
  read: boolean;
}

export interface BrowserLogEntry {
  id: string;
  timestamp: string;
  action: string;
  target?: string;
  status: 'ok' | 'blocked' | 'unavailable' | 'error';
  detail: string;
}

export interface BrowserInspectionResult {
  url: string;
  statusCode: number;
  title: string;
  description: string;
  headings: string[];
  linksCount: number;
  contentPreview: string;
  fetchedAt: string;
}

export interface BrowserRuntimeStatus {
  automationAvailable: boolean;
  engine: string;
  reason: string;
  urlInspectorAvailable: boolean;
  sensitiveConfirmationRequired: boolean;
  logs: BrowserLogEntry[];
  lastInspection?: BrowserInspectionResult;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  databaseMode: 'postgresql' | 'local-json';
  geminiConfigured: boolean;
  playwrightAvailable: boolean;
  activeModel: string;
  activeProvider: string;
}

export interface McpToolInfo {
  name: string;
  description: string;
  category: 'filesystem' | 'search' | 'execution' | 'visualization' | 'control';
  parameters: string[];
}

export interface A2AAgentCard {
  name: string;
  version: string;
  description: string;
  protocol: string;
  capabilities: string[];
  flows: AgentFlowType[];
}
