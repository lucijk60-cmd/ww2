import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import express from 'express';
import { store } from './server/db/store.ts';
import {
  assertRealPathInsideBase,
  createRateLimiter,
  isValidId,
  resolveSafeWorkspacePath,
  safeCompareTokens,
  sanitizeErrorMessage,
} from './server/security.ts';
import { getProviderRegistry, isGeminiConfigured, testProviderConnection } from './server/openmanus/llm.ts';
import { cancelRunningTask, runManusAgentTask } from './server/openmanus/manus_agent.ts';
import {
  createProjectDirectory,
  deleteProjectEntry,
  exportProjectAsZip,
  listProjectFiles,
  readProjectFile,
  readProjectFileBinary,
  searchProjectFiles,
  writeProjectFile,
} from './server/tools/filesystem.ts';
import { runSafeProjectCheck } from './server/tools/command_runner.ts';
import {
  detectPlaywrightRuntime,
  getBrowserStatus,
  inspectPublicUrl,
  recordUnavailableBrowserAction,
} from './server/openmanus/browser_adapter.ts';
import { OPENMANUS_A2A_CARD, OPENMANUS_MCP_TOOLS } from './server/openmanus/mcp_a2a.ts';
import type { AgentFlowType, ChartSpec, CitationSource, Project, TaskStep } from './src/types/openmanus.ts';

const startTimeMs = Date.now();
const PORT = Number(process.env.PORT) || 3000;

async function bootstrap() {
  await store.init();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const WORKSPACE_ACCESS_KEY = process.env.WORKSPACE_ACCESS_KEY?.trim() || '';
  const ALLOWED_FRAMEWORKS = new Set(['html-tailwind', 'react-vite', 'node-express', 'python-fastapi', 'typescript-lib']);
  const ALLOWED_KINDS = new Set(['website', 'software', 'data-analysis', 'general']);
  const ALLOWED_PROVIDERS = new Set(['gemini', 'groq', 'openai', 'ollama']);
  const ALLOWED_BROWSER_ACTIONS = new Set(['click', 'type', 'submit_form', 'purchase', 'payment', 'account_change', 'stop']);

  // Security headers (preserving AI Studio iframe compatibility & static preview CSP)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (process.env.NODE_ENV === 'production' && !req.path.startsWith('/api/')) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com;"
      );
    }
    next();
  });

  // Strict CORS handling
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (!origin) return next();

    const allowed = new Set<string>();
    if (process.env.APP_URL) allowed.add(process.env.APP_URL.replace(/\/+$/, ''));
    if (process.env.ALLOWED_ORIGINS) {
      for (const item of process.env.ALLOWED_ORIGINS.split(',')) {
        const clean = item.trim().replace(/\/+$/, '');
        if (clean) allowed.add(clean);
      }
    }
    const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
    const protoHeader = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    if (hostHeader) {
      allowed.add(`${protoHeader}://${hostHeader}`);
      allowed.add(`https://${hostHeader}`);
      allowed.add(`http://${hostHeader}`);
    }

    if (allowed.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '4mb' }));

  const generalLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 180 });
  const agentLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
  const authLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });
  app.use('/api', generalLimiter);

  // Optional workspace access key verification (active only when WORKSPACE_ACCESS_KEY is configured)
  app.get('/api/auth/status', (req, res) => {
    res.json({ required: Boolean(WORKSPACE_ACCESS_KEY) });
  });

  app.post('/api/auth/verify', authLimiter, (req, res) => {
    if (!WORKSPACE_ACCESS_KEY) {
      return res.json({ ok: true, required: false });
    }
    const provided = typeof req.body?.accessKey === 'string' ? req.body.accessKey.trim() : '';
    if (!provided || !safeCompareTokens(provided, WORKSPACE_ACCESS_KEY)) {
      return res.status(401).json({ error: 'Invalid workspace access key.' });
    }
    return res.json({ ok: true, required: true });
  });

  app.use('/api', (req, res, next) => {
    if (!WORKSPACE_ACCESS_KEY) return next();
    if (req.path === '/health' || req.path === '/auth/status' || req.path === '/auth/verify') {
      return next();
    }
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !safeCompareTokens(token, WORKSPACE_ACCESS_KEY)) {
      return res.status(401).json({ error: 'Authentication required. Provide a valid Bearer workspace access key.' });
    }
    next();
  });

  // --- Health & Config ---
  app.get('/api/health', (req, res) => {
    const settings = store.getSettings();
    const pw = detectPlaywrightRuntime();
    res.json({
      status: 'ok',
      service: 'OpenManus AI Workspace',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - startTimeMs) / 1000),
      databaseMode: store.getDatabaseMode(),
      geminiConfigured: isGeminiConfigured(),
      playwrightAvailable: pw.available,
      activeModel: settings.activeModel,
      activeProvider: settings.activeProvider,
    });
  });

  app.get('/api/config', (req, res) => {
    res.json({ settings: store.getSettings() });
  });

  app.patch('/api/config', async (req, res) => {
    try {
      const body = req.body ?? {};
      const allowedPatch: Record<string, unknown> = {};
      if (body.theme === 'dark' || body.theme === 'light') allowedPatch.theme = body.theme;
      if (['gemini', 'groq', 'openai', 'ollama'].includes(body.activeProvider)) {
        allowedPatch.activeProvider = body.activeProvider;
      }
      if (typeof body.activeModel === 'string' && body.activeModel.trim()) {
        allowedPatch.activeModel = body.activeModel.trim().slice(0, 80);
      }
      if (['low', 'medium', 'high'].includes(body.thinkingLevel)) {
        allowedPatch.thinkingLevel = body.thinkingLevel;
      }
      if (typeof body.maxAgentSteps === 'number') {
        allowedPatch.maxAgentSteps = body.maxAgentSteps;
      }
      if (typeof body.enableSearchGrounding === 'boolean') {
        allowedPatch.enableSearchGrounding = body.enableSearchGrounding;
      }
      if (typeof body.enableUrlContext === 'boolean') {
        allowedPatch.enableUrlContext = body.enableUrlContext;
      }
      if (typeof body.requireBrowserActionConfirm === 'boolean') {
        allowedPatch.requireBrowserActionConfirm = body.requireBrowserActionConfirm;
      }
      if (typeof body.workspaceName === 'string' && body.workspaceName.trim()) {
        allowedPatch.workspaceName = body.workspaceName.trim().slice(0, 60);
      }
      if (
        ['html-tailwind', 'react-vite', 'node-express', 'python-fastapi', 'typescript-lib'].includes(
          body.defaultFramework
        )
      ) {
        allowedPatch.defaultFramework = body.defaultFramework;
      }

      const updated = await store.updateSettings(allowedPatch);
      res.json({ settings: updated });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  // --- Dashboard Aggregates ---
  app.get('/api/dashboard', (req, res) => {
    const tasks = store.listTasks();
    const projects = store.listProjects();
    const settings = store.getSettings();
    const stats = {
      totalTasks: tasks.length,
      completedTasks: tasks.filter((t) => t.status === 'completed').length,
      runningTasks: tasks.filter((t) => t.status === 'running').length,
      failedTasks: tasks.filter((t) => t.status === 'failed').length,
      cancelledTasks: tasks.filter((t) => t.status === 'cancelled').length,
    };
    res.json({
      stats,
      activeModel: settings.activeModel,
      activeProvider: settings.activeProvider,
      databaseMode: store.getDatabaseMode(),
      geminiConfigured: isGeminiConfigured(),
      recentProjects: projects.slice(0, 6),
      recentTasks: tasks.slice(0, 8),
      notifications: store.listNotifications().slice(0, 10),
    });
  });

  // --- Providers & Testing ---
  app.get('/api/providers', (req, res) => {
    res.json({
      providers: getProviderRegistry(),
      settings: store.getSettings(),
    });
  });

  app.post('/api/providers/test', agentLimiter, async (req, res) => {
    const rawProvider = req.body?.providerId;
    if (rawProvider !== undefined && (typeof rawProvider !== 'string' || !ALLOWED_PROVIDERS.has(rawProvider))) {
      return res.status(400).json({ error: 'Invalid provider ID.' });
    }
    const providerId = rawProvider || store.getSettings().activeProvider;
    const modelId =
      typeof req.body?.modelId === 'string' && req.body.modelId.trim()
        ? req.body.modelId.trim().slice(0, 80)
        : store.getSettings().activeModel;
    const result = await testProviderConnection(providerId, modelId);
    res.json(result);
  });

  app.get('/api/mcp-a2a', (req, res) => {
    res.json({
      mcpTools: OPENMANUS_MCP_TOOLS,
      a2aCard: OPENMANUS_A2A_CARD,
    });
  });

  // --- Notifications ---
  app.get('/api/notifications', (req, res) => {
    res.json({ notifications: store.listNotifications() });
  });

  app.post('/api/notifications/read-all', async (req, res) => {
    await store.markAllNotificationsRead();
    res.json({ ok: true });
  });

  // --- Projects ---
  app.get('/api/projects', (req, res) => {
    res.json({ projects: store.listProjects() });
  });

  app.post('/api/projects', async (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const rawFramework = req.body?.framework ?? store.getSettings().defaultFramework;
      const rawKind = req.body?.kind ?? 'software';

      if (!name) {
        return res.status(400).json({ error: 'Project name is required.' });
      }
      if (typeof rawFramework !== 'string' || !ALLOWED_FRAMEWORKS.has(rawFramework)) {
        return res.status(400).json({ error: 'Invalid project framework.' });
      }
      if (typeof rawKind !== 'string' || !ALLOWED_KINDS.has(rawKind)) {
        return res.status(400).json({ error: 'Invalid project kind.' });
      }

      const project = await store.createProject({
        name,
        description,
        framework: rawFramework as Project['framework'],
        kind: rawKind as Project['kind'],
      });
      res.status(201).json({ project });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.patch('/api/projects/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid project ID.' });
    const updated = await store.updateProject(req.params.id, {
      ...(typeof req.body?.name === 'string' ? { name: req.body.name.trim().slice(0, 80) } : {}),
      ...(typeof req.body?.description === 'string' ? { description: req.body.description.trim().slice(0, 500) } : {}),
    });
    if (!updated) return res.status(404).json({ error: 'Project not found.' });
    res.json({ project: updated });
  });

  app.delete('/api/projects/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid project ID.' });
    const deleted = await store.deleteProject(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Project not found.' });
    res.json({ ok: true });
  });

  // --- Project Files (strictly sandboxed) ---
  app.get('/api/projects/:id/files', (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const subDir = typeof req.query.dir === 'string' ? req.query.dir : '';
      const files = listProjectFiles(req.params.id, subDir);
      res.json({ files });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.get('/api/projects/:id/file', (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const filePath = String(req.query.path || '');
      const file = readProjectFile(req.params.id, filePath);
      res.json({ file });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.put('/api/projects/:id/file', async (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const filePath = typeof req.body?.path === 'string' ? req.body.path : '';
      if (typeof req.body?.content !== 'string') {
        return res.status(400).json({ error: 'File content must be a string.' });
      }
      const result = writeProjectFile(req.params.id, filePath, req.body.content);
      await store.updateProject(req.params.id, {});
      res.json({ file: result });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/projects/:id/mkdir', async (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const dirPath = typeof req.body?.path === 'string' ? req.body.path : '';
      const created = createProjectDirectory(req.params.id, dirPath);
      await store.updateProject(req.params.id, {});
      res.json({ directory: created });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/projects/:id/upload', async (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const filePath = typeof req.body?.path === 'string' ? req.body.path : '';
      if (typeof req.body?.content !== 'string') {
        return res.status(400).json({ error: 'File content must be a string.' });
      }
      const result = writeProjectFile(req.params.id, filePath, req.body.content);
      await store.updateProject(req.params.id, {});
      res.json({ file: result });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.delete('/api/projects/:id/file', async (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const filePath = String(req.query.path || req.body?.path || '');
      deleteProjectEntry(req.params.id, filePath);
      await store.updateProject(req.params.id, {});
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.get('/api/projects/:id/search', (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const q = String(req.query.q || '');
      const results = searchProjectFiles(req.params.id, q);
      res.json({ results });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.get('/api/projects/:id/download', (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const filePath = String(req.query.path || '');
      const { buffer, filename } = readProjectFileBinary(req.params.id, filePath);
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.send(buffer);
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.get('/api/projects/:id/export-zip', async (req, res) => {
    try {
      const project = isValidId(req.params.id) ? store.getProject(req.params.id) : undefined;
      if (!project) return res.status(404).json({ error: 'Project not found.' });
      const zipBuffer = await exportProjectAsZip(project.id);
      const safeName = project.name.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'project';
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.zip"`);
      res.setHeader('Content-Type', 'application/zip');
      res.send(zipBuffer);
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/projects/:id/check', async (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const mode = (['validate', 'build', 'test', 'lint'].includes(String(req.body?.mode))
        ? String(req.body.mode)
        : 'validate') as 'validate' | 'build' | 'test' | 'lint';
      const result = await runSafeProjectCheck(req.params.id, mode);
      res.json({ result });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  // Safe static preview route for Website Builder iframe
  app.get('/api/projects/:id/preview/*', (req, res) => {
    try {
      if (!isValidId(req.params.id) || !store.getProject(req.params.id)) {
        return res.status(404).send('Project not found');
      }
      const rel = (req.params as Record<string, string>)[0] || 'index.html';
      const baseDir = store.getProjectDir(req.params.id);
      const safePath = resolveSafeWorkspacePath(baseDir, rel);
      assertRealPathInsideBase(baseDir, safePath);
      if (!fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
        return res.status(404).send(`Preview file not found: ${rel}`);
      }
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com https://fonts.googleapis.com https://fonts.gstatic.com data: blob:; connect-src 'none';"
      );
      res.sendFile(safePath);
    } catch {
      res.status(400).send('Invalid preview path');
    }
  });

  // --- Conversations & Messages ---
  app.get('/api/conversations', (req, res) => {
    res.json({ conversations: store.listConversations() });
  });

  app.post('/api/conversations', async (req, res) => {
    const title = String(req.body?.title || 'New Conversation');
    const projectId = typeof req.body?.projectId === 'string' && isValidId(req.body.projectId) ? req.body.projectId : undefined;
    const flowType = (['manus_general', 'website_builder', 'software_developer', 'data_analysis'].includes(
      String(req.body?.flowType)
    )
      ? String(req.body.flowType)
      : 'manus_general') as AgentFlowType;
    const conversation = await store.createConversation({ title, projectId, flowType });
    res.status(201).json({ conversation });
  });

  app.delete('/api/conversations/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid conversation ID.' });
    await store.deleteConversation(req.params.id);
    res.json({ ok: true });
  });

  app.get('/api/conversations/:id/messages', (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid conversation ID.' });
    res.json({ messages: store.listMessages(req.params.id) });
  });

  // --- Tasks ---
  app.get('/api/tasks', (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    res.json({ tasks: store.listTasks(status) });
  });

  app.get('/api/tasks/:id', (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid task ID.' });
    const task = store.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    res.json({ task });
  });

  app.post('/api/tasks/:id/cancel', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid task ID.' });
    const cancelledLive = cancelRunningTask(req.params.id);
    const task = store.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    if (!cancelledLive && task.status === 'running') {
      task.status = 'cancelled';
      task.completedAt = new Date().toISOString();
      await store.saveTask(task);
    }
    res.json({ ok: true, cancelledLive, task });
  });

  app.delete('/api/tasks/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid task ID.' });
    const deleted = await store.deleteTask(req.params.id);
    res.json({ ok: deleted });
  });

  // --- OpenManus Agent Execution (SSE Stream) ---
  app.post('/api/agent/run', agentLimiter, async (req, res) => {
    if (typeof req.body?.prompt !== 'string') {
      return res.status(400).json({ error: 'Prompt must be a non-empty string.' });
    }
    const prompt = req.body.prompt.trim();
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required.' });
    }
    if (prompt.length > 16_000) {
      return res.status(400).json({ error: 'Prompt exceeds 16,000 character limit.' });
    }

    const flowType = (['manus_general', 'website_builder', 'software_developer', 'data_analysis'].includes(
      String(req.body?.flowType)
    )
      ? String(req.body.flowType)
      : 'manus_general') as AgentFlowType;

    const projectId =
      typeof req.body?.projectId === 'string' && isValidId(req.body.projectId) ? req.body.projectId : undefined;
    let conversationId =
      typeof req.body?.conversationId === 'string' && isValidId(req.body.conversationId)
        ? req.body.conversationId
        : undefined;

    const attachmentsSummary =
      typeof req.body?.attachmentsSummary === 'string' ? req.body.attachmentsSummary.slice(0, 12_000) : undefined;
    const attachmentsMeta = Array.isArray(req.body?.attachments)
      ? req.body.attachments.slice(0, 5).map((a: Record<string, unknown>) => ({
          name: String(a.name || 'file'),
          size: Number(a.size || 0),
          mimeType: String(a.mimeType || 'text/plain'),
        }))
      : undefined;

    if (!conversationId && req.body?.createConversation !== false) {
      const conv = await store.createConversation({
        title: prompt.slice(0, 64),
        projectId,
        flowType,
      });
      conversationId = conv.id;
    }

    const conv = conversationId ? store.getConversation(conversationId) : undefined;

    if (conversationId) {
      await store.addMessage({
        id: `msg_${crypto.randomBytes(6).toString('hex')}`,
        conversationId,
        role: 'user',
        content: prompt,
        createdAt: new Date().toISOString(),
        attachments: attachmentsMeta,
      });
    }

    // Configure SSE stream
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    if (conversationId) {
      sendEvent({ type: 'conversation', conversationId });
    }

    const collectedSteps: TaskStep[] = [];
    const collectedCharts: ChartSpec[] = [];
    let collectedSources: CitationSource[] = [];
    let currentTaskId = '';

    req.on('close', () => {
      if (currentTaskId) {
        cancelRunningTask(currentTaskId);
      }
    });

    await runManusAgentTask({
      prompt,
      flowType,
      projectId,
      conversationId,
      previousInteractionId: conv?.lastInteractionId,
      attachmentsSummary,
      onEvent: async (ev) => {
        if (ev.type === 'task_created') {
          currentTaskId = ev.task.id;
        }
        if (ev.type === 'step') {
          collectedSteps.push(ev.step);
        }
        if (ev.type === 'chart') {
          collectedCharts.push(ev.chart);
        }
        if (ev.type === 'sources') {
          collectedSources = ev.sources;
        }
        if (ev.type === 'completed' && conversationId) {
          await store.addMessage({
            id: `msg_${crypto.randomBytes(6).toString('hex')}`,
            conversationId,
            role: 'assistant',
            content: ev.finalText,
            createdAt: new Date().toISOString(),
            taskId: ev.task.id,
            steps: collectedSteps,
            sources: collectedSources,
            charts: collectedCharts,
          });
        }
        if (ev.type === 'error' && conversationId) {
          await store.addMessage({
            id: `msg_${crypto.randomBytes(6).toString('hex')}`,
            conversationId,
            role: 'assistant',
            content: '',
            createdAt: new Date().toISOString(),
            taskId: ev.task.id,
            steps: collectedSteps,
            error: ev.error,
          });
        }
        sendEvent(ev as unknown as Record<string, unknown>);
      },
    });

    if (!res.writableEnded) {
      res.end();
    }
  });

  // --- Browser Automation Adapter ---
  app.get('/api/browser/status', (req, res) => {
    res.json(getBrowserStatus());
  });

  app.post('/api/browser/inspect', agentLimiter, async (req, res) => {
    try {
      const url = String(req.body?.url || '').trim();
      if (!url) return res.status(400).json({ error: 'URL is required.' });
      const inspection = await inspectPublicUrl(url);
      res.json({ inspection, status: getBrowserStatus(inspection) });
    } catch (err) {
      res.status(400).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/browser/action', async (req, res) => {
    try {
      const action = typeof req.body?.action === 'string' ? req.body.action.trim() : '';
      if (!ALLOWED_BROWSER_ACTIONS.has(action)) {
        return res.status(400).json({ error: 'Unsupported browser action.' });
      }
      const target = typeof req.body?.target === 'string' ? req.body.target.slice(0, 500) : undefined;
      const confirmed = Boolean(req.body?.confirmed);
      await recordUnavailableBrowserAction(action, target, confirmed);
      res.json({ ok: true });
    } catch (err) {
      res.status(503).json({
        error: sanitizeErrorMessage(err),
        status: getBrowserStatus(),
      });
    }
  });

  // --- Data Management ---
  app.post('/api/data/clear-history', async (req, res) => {
    await store.clearHistoryData();
    res.json({ ok: true });
  });

  // --- Frontend Serving (Vite Dev Middleware vs Production Dist) ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API route not found.' });
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Sanitized error handler (catches malformed JSON payloads and unexpected errors without leaking stack traces)
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
    if (err instanceof SyntaxError && status === 400) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    if (status === 413) {
      return res.status(413).json({ error: 'Request payload exceeds 4 MB limit.' });
    }
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: status >= 500 ? 'Internal server error.' : sanitizeErrorMessage(err),
    });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[OpenManus AI Workspace] Server running on http://0.0.0.0:${PORT} (db: ${store.getDatabaseMode()})`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start OpenManus server:', err);
  process.exit(1);
});
