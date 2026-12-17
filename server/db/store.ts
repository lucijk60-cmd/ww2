import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Pool } from 'pg';
import type {
  AgentTask,
  BrowserLogEntry,
  ChatMessage,
  Conversation,
  NotificationItem,
  Project,
  WorkspaceSettings,
} from '../../src/types/openmanus.ts';
import { isValidId } from '../security.ts';

export const DATA_DIR = path.resolve(process.cwd(), '.openmanus-data');
export const WORKSPACES_ROOT = path.resolve(process.cwd(), '.openmanus-workspaces');
const LOCAL_STATE_FILE = path.join(DATA_DIR, 'state.json');

interface PersistedState {
  settings: WorkspaceSettings;
  projects: Project[];
  conversations: Conversation[];
  messages: ChatMessage[];
  tasks: AgentTask[];
  notifications: NotificationItem[];
  browserLogs: BrowserLogEntry[];
}

const DEFAULT_SETTINGS: WorkspaceSettings = {
  theme: 'dark',
  activeProvider: 'gemini',
  activeModel: 'gemini-4-hydrogen',
  thinkingLevel: 'medium',
  maxAgentSteps: 8,
  enableSearchGrounding: true,
  enableUrlContext: true,
  requireBrowserActionConfirm: true,
  workspaceName: 'OpenManus Workspace',
  defaultFramework: 'html-tailwind',
};

function createStarterProject(): Project {
  const now = new Date().toISOString();
  return {
    id: 'proj_starter_manus',
    name: 'openmanus-starter',
    description: 'Default workspace sandbox with sample starter files for testing OpenManus tools.',
    framework: 'html-tailwind',
    kind: 'website',
    createdAt: now,
    updatedAt: now,
    lastBuildStatus: 'idle',
  };
}

function seedStarterFiles(projectId: string) {
  const projDir = path.join(WORKSPACES_ROOT, projectId);
  if (!fs.existsSync(projDir)) {
    fs.mkdirSync(projDir, { recursive: true });
  }
  const indexPath = path.join(projDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    fs.writeFileSync(
      indexPath,
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>OpenManus Starter Project</title>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <main class="container">
      <h1>OpenManus Starter Workspace</h1>
      <p>Edit this project directly in the File Manager, Website Builder, or via the AI Assistant.</p>
      <button id="counter-btn" type="button">Clicked 0 times</button>
    </main>
    <script src="app.js"></script>
  </body>
</html>
`,
      'utf-8'
    );
    fs.writeFileSync(
      path.join(projDir, 'styles.css'),
      `:root {
  color-scheme: dark;
  font-family: system-ui, -apple-system, sans-serif;
}
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #0b1020;
  color: #f8fafc;
}
.container {
  max-width: 560px;
  padding: 2rem;
  border: 1px solid #1e293b;
  border-radius: 12px;
  background: #111827;
}
button {
  margin-top: 1rem;
  padding: 0.6rem 1.1rem;
  border: none;
  border-radius: 8px;
  background: #6366f1;
  color: white;
  font-weight: 600;
  cursor: pointer;
}
`,
      'utf-8'
    );
    fs.writeFileSync(
      path.join(projDir, 'app.js'),
      `let count = 0;
const btn = document.getElementById('counter-btn');
if (btn) {
  btn.addEventListener('click', () => {
    count += 1;
    btn.textContent = \`Clicked \${count} time\${count === 1 ? '' : 's'}\`;
  });
}
`,
      'utf-8'
    );
    fs.writeFileSync(
      path.join(projDir, 'README.md'),
      `# OpenManus Starter Project

This sandbox directory is managed by OpenManus AI Workspace.
All file operations are strictly confined to this project directory.
`,
      'utf-8'
    );
  }
}

class WorkspaceStore {
  private pool: Pool | null = null;
  private mode: 'postgresql' | 'local-json' = 'local-json';
  private state: PersistedState = {
    settings: { ...DEFAULT_SETTINGS },
    projects: [],
    conversations: [],
    messages: [],
    tasks: [],
    notifications: [],
    browserLogs: [],
  };

  async init(): Promise<void> {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(WORKSPACES_ROOT, { recursive: true });

    const dbUrl = process.env.DATABASE_URL?.trim();
    if (dbUrl) {
      try {
        this.pool = new Pool({
          connectionString: dbUrl,
          ssl: dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
          max: 5,
        });
        await this.initPostgresSchema();
        await this.loadFromPostgres();
        this.mode = 'postgresql';
      } catch (err) {
        console.error('[Store] PostgreSQL init failed, falling back to local JSON store:', err);
        this.pool = null;
        this.mode = 'local-json';
        this.loadFromLocalJson();
      }
    } else {
      this.mode = 'local-json';
      this.loadFromLocalJson();
    }

    if (this.state.projects.length === 0) {
      const starter = createStarterProject();
      this.state.projects.push(starter);
      seedStarterFiles(starter.id);
      await this.persistState();
    } else {
      for (const proj of this.state.projects) {
        const dir = path.join(WORKSPACES_ROOT, proj.id);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
      }
    }
  }

  private async initPostgresSchema(): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS openmanus_kv (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  private async loadFromPostgres(): Promise<void> {
    if (!this.pool) return;
    const res = await this.pool.query<{ value: PersistedState }>(
      'SELECT value FROM openmanus_kv WHERE key = $1',
      ['workspace_state']
    );
    if (res.rows.length > 0 && res.rows[0].value) {
      this.state = {
        ...this.state,
        ...res.rows[0].value,
        settings: { ...DEFAULT_SETTINGS, ...(res.rows[0].value.settings ?? {}) },
      };
    }
  }

  private loadFromLocalJson(): void {
    if (fs.existsSync(LOCAL_STATE_FILE)) {
      try {
        const raw = fs.readFileSync(LOCAL_STATE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        this.state = {
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
          projects: Array.isArray(parsed.projects) ? parsed.projects : [],
          conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          browserLogs: Array.isArray(parsed.browserLogs) ? parsed.browserLogs : [],
        };
      } catch {
        // Keep clean defaults if file is malformed
      }
    }
  }

  private async persistState(): Promise<void> {
    if (this.mode === 'postgresql' && this.pool) {
      await this.pool.query(
        `INSERT INTO openmanus_kv (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        ['workspace_state', JSON.stringify(this.state)]
      );
      return;
    }

    const tmpPath = `${LOCAL_STATE_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
    fs.renameSync(tmpPath, LOCAL_STATE_FILE);
  }

  getDatabaseMode(): 'postgresql' | 'local-json' {
    return this.mode;
  }

  getProjectDir(projectId: string): string {
    if (!isValidId(projectId)) {
      throw new Error('Invalid project ID.');
    }
    const dir = path.resolve(WORKSPACES_ROOT, projectId);
    if (!dir.startsWith(WORKSPACES_ROOT + path.sep)) {
      throw new Error('Invalid project workspace path.');
    }
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  getSettings(): WorkspaceSettings {
    return { ...this.state.settings };
  }

  async updateSettings(patch: Partial<WorkspaceSettings>): Promise<WorkspaceSettings> {
    this.state.settings = {
      ...this.state.settings,
      ...patch,
      maxAgentSteps: Math.min(20, Math.max(1, Number(patch.maxAgentSteps ?? this.state.settings.maxAgentSteps))),
    };
    await this.persistState();
    return this.getSettings();
  }

  listProjects(): Project[] {
    return [...this.state.projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getProject(id: string): Project | undefined {
    return this.state.projects.find((p) => p.id === id);
  }

  async createProject(input: {
    name: string;
    description: string;
    framework: Project['framework'];
    kind: Project['kind'];
  }): Promise<Project> {
    const now = new Date().toISOString();
    const id = `proj_${crypto.randomBytes(6).toString('hex')}`;
    const project: Project = {
      id,
      name: input.name.trim().slice(0, 80),
      description: input.description.trim().slice(0, 500),
      framework: input.framework,
      kind: input.kind,
      createdAt: now,
      updatedAt: now,
      lastBuildStatus: 'idle',
    };
    this.state.projects.unshift(project);
    fs.mkdirSync(this.getProjectDir(id), { recursive: true });
    await this.persistState();
    return project;
  }

  async updateProject(id: string, patch: Partial<Project>): Promise<Project | undefined> {
    const idx = this.state.projects.findIndex((p) => p.id === id);
    if (idx === -1) return undefined;
    this.state.projects[idx] = {
      ...this.state.projects[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    await this.persistState();
    return this.state.projects[idx];
  }

  async deleteProject(id: string): Promise<boolean> {
    const idx = this.state.projects.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.state.projects.splice(idx, 1);
    const dir = path.resolve(WORKSPACES_ROOT, id);
    if (dir.startsWith(WORKSPACES_ROOT + path.sep) && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    await this.persistState();
    return true;
  }

  listConversations(): Conversation[] {
    return [...this.state.conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getConversation(id: string): Conversation | undefined {
    return this.state.conversations.find((c) => c.id === id);
  }

  async createConversation(input: {
    title: string;
    projectId?: string;
    flowType?: Conversation['flowType'];
  }): Promise<Conversation> {
    const now = new Date().toISOString();
    const conv: Conversation = {
      id: `conv_${crypto.randomBytes(6).toString('hex')}`,
      title: input.title.trim().slice(0, 120) || 'New Conversation',
      projectId: input.projectId,
      flowType: input.flowType ?? 'manus_general',
      createdAt: now,
      updatedAt: now,
    };
    this.state.conversations.unshift(conv);
    await this.persistState();
    return conv;
  }

  async updateConversation(id: string, patch: Partial<Conversation>): Promise<void> {
    const idx = this.state.conversations.findIndex((c) => c.id === id);
    if (idx !== -1) {
      this.state.conversations[idx] = {
        ...this.state.conversations[idx],
        ...patch,
        id,
        updatedAt: new Date().toISOString(),
      };
      await this.persistState();
    }
  }

  async deleteConversation(id: string): Promise<void> {
    this.state.conversations = this.state.conversations.filter((c) => c.id !== id);
    this.state.messages = this.state.messages.filter((m) => m.conversationId !== id);
    await this.persistState();
  }

  listMessages(conversationId: string): ChatMessage[] {
    return this.state.messages
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async addMessage(msg: ChatMessage): Promise<void> {
    this.state.messages.push(msg);
    const conv = this.state.conversations.find((c) => c.id === msg.conversationId);
    if (conv) {
      conv.updatedAt = msg.createdAt;
    }
    await this.persistState();
  }

  listTasks(statusFilter?: string): AgentTask[] {
    const list = [...this.state.tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!statusFilter || statusFilter === 'all') return list;
    return list.filter((t) => t.status === statusFilter);
  }

  getTask(id: string): AgentTask | undefined {
    return this.state.tasks.find((t) => t.id === id);
  }

  async saveTask(task: AgentTask): Promise<void> {
    const idx = this.state.tasks.findIndex((t) => t.id === task.id);
    if (idx === -1) {
      this.state.tasks.unshift(task);
    } else {
      this.state.tasks[idx] = task;
    }
    // Keep up to 200 recent tasks
    if (this.state.tasks.length > 200) {
      this.state.tasks = this.state.tasks.slice(0, 200);
    }
    await this.persistState();
  }

  async deleteTask(id: string): Promise<boolean> {
    const before = this.state.tasks.length;
    this.state.tasks = this.state.tasks.filter((t) => t.id !== id);
    if (this.state.tasks.length !== before) {
      await this.persistState();
      return true;
    }
    return false;
  }

  listNotifications(): NotificationItem[] {
    return [...this.state.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 40);
  }

  async addNotification(item: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>): Promise<NotificationItem> {
    const full: NotificationItem = {
      ...item,
      id: `notif_${crypto.randomBytes(5).toString('hex')}`,
      createdAt: new Date().toISOString(),
      read: false,
    };
    this.state.notifications.unshift(full);
    this.state.notifications = this.state.notifications.slice(0, 40);
    await this.persistState();
    return full;
  }

  async markAllNotificationsRead(): Promise<void> {
    this.state.notifications = this.state.notifications.map((n) => ({ ...n, read: true }));
    await this.persistState();
  }

  listBrowserLogs(): BrowserLogEntry[] {
    return [...this.state.browserLogs].slice(0, 50);
  }

  async addBrowserLog(entry: Omit<BrowserLogEntry, 'id' | 'timestamp'>): Promise<BrowserLogEntry> {
    const full: BrowserLogEntry = {
      ...entry,
      id: `blog_${crypto.randomBytes(5).toString('hex')}`,
      timestamp: new Date().toISOString(),
    };
    this.state.browserLogs.unshift(full);
    this.state.browserLogs = this.state.browserLogs.slice(0, 50);
    await this.persistState();
    return full;
  }

  async clearHistoryData(): Promise<void> {
    this.state.tasks = [];
    this.state.conversations = [];
    this.state.messages = [];
    this.state.notifications = [];
    this.state.browserLogs = [];
    await this.persistState();
  }
}

export const store = new WorkspaceStore();
