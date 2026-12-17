import crypto from 'crypto';
import type {
  AgentFlowType,
  AgentTask,
  ChartSpec,
  CitationSource,
  TaskStep,
} from '../../src/types/openmanus.ts';
import { store } from '../db/store.ts';
import { sanitizeErrorMessage } from '../security.ts';
import { getGeminiClient } from './llm.ts';
import { executeOpenManusTool, getOpenManusFunctionTools } from './tool_collection.ts';

export type AgentStreamEvent =
  | { type: 'task_created'; task: AgentTask }
  | { type: 'step'; step: TaskStep }
  | { type: 'delta'; text: string }
  | { type: 'chart'; chart: ChartSpec }
  | { type: 'sources'; sources: CitationSource[] }
  | { type: 'files_changed'; projectId: string }
  | { type: 'completed'; task: AgentTask; finalText: string }
  | { type: 'cancelled'; task: AgentTask }
  | { type: 'error'; task: AgentTask; error: string };

const activeTaskControllers = new Map<string, AbortController>();

export function cancelRunningTask(taskId: string): boolean {
  const controller = activeTaskControllers.get(taskId);
  if (controller) {
    controller.abort();
    return true;
  }
  return false;
}

function buildSystemInstruction(flowType: AgentFlowType, projectId?: string, framework?: string): string {
  const workspaceInfo = projectId
    ? `An active sandboxed project workspace (id: ${projectId}, framework: ${framework || 'html-tailwind'}) is mounted. Use list_workspace_files, str_replace_editor, and run_project_check to inspect, create, modify, and verify files.`
    : 'No project workspace is mounted for this conversation. Answer directly or use search/chart tools as appropriate.';

  if (flowType === 'website_builder') {
    return [
      'You are OpenManus Website Builder Agent operating inside a structured Think-Act tool-calling loop.',
      workspaceInfo,
      'Mandatory workflow:',
      '1. Briefly outline a clean architectural & file plan before generating code.',
      '2. Create complete, production-quality website files in the workspace using str_replace_editor (command: "create"). For html-tailwind or static sites, always create index.html as the entry point plus cleanly linked styles.css and app.js (or self-contained Tailwind CDN + custom styles/scripts). Ensure every asset link resolves inside the workspace.',
      '3. Always run run_project_check (mode: "build") after creating/updating files to verify HTML, CSS, and JS syntax.',
      '4. If any check reports an error, fix the file and re-run run_project_check until clean.',
      '5. Call terminate when finished, then summarize the exact files created and verification results honestly.',
    ].join('\n');
  }

  if (flowType === 'software_developer') {
    return [
      'You are OpenManus Software Developer Agent operating inside a structured Think-Act tool-calling loop.',
      workspaceInfo,
      'Workflow:',
      '1. Inspect existing workspace files with list_workspace_files and str_replace_editor (command: "view") before editing.',
      '2. Implement modular, well-typed code across multiple files as needed using str_replace_editor ("create" or "str_replace").',
      '3. Verify your work with run_project_check (mode: "validate", "lint", or "test"). Include unit tests (*.test.js) when asked for tested software.',
      '4. Never claim tests or builds passed unless run_project_check returned ok: true.',
      '5. Call terminate when done and provide an accurate summary of files changed and checks executed.',
    ].join('\n');
  }

  if (flowType === 'data_analysis') {
    return [
      'You are OpenManus Data Analysis Agent.',
      workspaceInfo,
      'When analyzing quantitative data or comparisons, use create_chart to generate structured bar, line, or pie charts alongside clear analytical explanations.',
      'Do not invent fake measurements; clearly distinguish provided/verified data from estimates.',
    ].join('\n');
  }

  return [
    'You are OpenManus, a modular AI agent orchestrator with tool calling, workspace file editing, project verification, and web grounding.',
    workspaceInfo,
    'Be concise, accurate, and transparent about every tool action executed. Never claim a file edit or check succeeded unless the tool returned ok: true.',
  ].join('\n');
}

function makeStep(
  stepNumber: number,
  type: TaskStep['type'],
  title: string,
  detail: string,
  extra?: Partial<TaskStep>
): TaskStep {
  return {
    id: `step_${crypto.randomBytes(4).toString('hex')}`,
    stepNumber,
    type,
    title,
    detail,
    timestamp: new Date().toISOString(),
    ...extra,
  };
}

export interface RunAgentParams {
  prompt: string;
  flowType: AgentFlowType;
  projectId?: string;
  conversationId?: string;
  previousInteractionId?: string;
  attachmentsSummary?: string;
  onEvent: (event: AgentStreamEvent) => void;
}

export async function runManusAgentTask(params: RunAgentParams): Promise<AgentTask> {
  const settings = store.getSettings();
  const project = params.projectId ? store.getProject(params.projectId) : undefined;

  const taskId = `task_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  const startedMs = Date.now();

  const task: AgentTask = {
    id: taskId,
    title: params.prompt.trim().slice(0, 72) || 'Agent Task',
    prompt: params.prompt,
    flowType: params.flowType,
    projectId: project?.id,
    conversationId: params.conversationId,
    model: settings.activeModel,
    provider: settings.activeProvider,
    status: 'running',
    createdAt: now,
    startedAt: now,
    steps: [],
  };

  const controller = new AbortController();
  activeTaskControllers.set(taskId, controller);

  await store.saveTask(task);
  params.onEvent({ type: 'task_created', task });

  const charts: ChartSpec[] = [];
  const sourcesMap = new Map<string, CitationSource>();
  let filesModified = false;
  let finalSummary = '';
  let stepCounter = 0;

  const pushStep = async (step: TaskStep) => {
    task.steps.push(step);
    await store.saveTask(task);
    params.onEvent({ type: 'step', step });
  };

  try {
    if (settings.activeProvider !== 'gemini') {
      return await runExternalOpenAICompatibleTask({
        params,
        task,
        settings,
        projectFramework: project?.framework,
        controller,
        startedMs,
        pushStep,
        onFilesChanged: () => {
          filesModified = true;
          if (project) params.onEvent({ type: 'files_changed', projectId: project.id });
        },
        onChart: (chart) => {
          charts.push(chart);
          params.onEvent({ type: 'chart', chart });
        },
      });
    }

    const ai = getGeminiClient();
    const systemInstruction = buildSystemInstruction(params.flowType, project?.id, project?.framework);

    const functionTools = getOpenManusFunctionTools(Boolean(project));
    const tools: Array<Record<string, unknown>> = [...functionTools];
    if (settings.enableSearchGrounding) {
      tools.push({ type: 'google_search' });
    }
    if (settings.enableUrlContext) {
      tools.push({ type: 'url_context' });
    }

    const fullUserPrompt = params.attachmentsSummary
      ? `${params.prompt}\n\n[Attached Context]\n${params.attachmentsSummary}`
      : params.prompt;

    const maxSteps = Math.max(1, Math.min(16, settings.maxAgentSteps || 8));
    let currentInteractionId = params.previousInteractionId;
    let nextInput: unknown = fullUserPrompt;
    let accumulatedText = '';
    let terminatedByTool = false;

    await pushStep(
      makeStep(++stepCounter, 'status', 'Initialized OpenManus Loop', `Model: ${settings.activeModel} · Flow: ${params.flowType}`)
    );

    for (let turn = 0; turn < maxSteps; turn++) {
      if (controller.signal.aborted) {
        throw new Error('TASK_CANCELLED');
      }

      const interaction = await ai.interactions.create({
        model: settings.activeModel,
        input: nextInput as never,
        ...(currentInteractionId ? { previous_interaction_id: currentInteractionId } : {}),
        system_instruction: systemInstruction,
        tools: tools as never,
        generation_config: {
          thinking_level: settings.thinkingLevel,
        },
      });

      if (controller.signal.aborted) {
        throw new Error('TASK_CANCELLED');
      }

      currentInteractionId = interaction.id;
      if (params.conversationId && currentInteractionId) {
        await store.updateConversation(params.conversationId, { lastInteractionId: currentInteractionId });
      }

      const steps = interaction.steps ?? [];
      const pendingCalls: Array<{ id: string; name: string; arguments?: unknown }> = [];

      for (const step of steps) {
        if (step.type === 'thought') {
          const thoughtText = (step.summary ?? [])
            .filter((c): c is { type: 'text'; text: string } => c.type === 'text' && typeof (c as { text?: string }).text === 'string')
            .map((c) => c.text)
            .join('');
          if (thoughtText.trim()) {
            await pushStep(makeStep(++stepCounter, 'thought', 'Reasoning', thoughtText.trim()));
          }
        } else if (step.type === 'function_call') {
          pendingCalls.push({
            id: step.id,
            name: step.name,
            arguments: step.arguments,
          });
        } else if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !sourcesMap.has(ann.url)) {
                  sourcesMap.set(ann.url, { url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      if (interaction.output_text) {
        accumulatedText = interaction.output_text;
      }

      if (pendingCalls.length === 0) {
        break;
      }

      const resultSteps: Array<{ type: 'function_result'; call_id: string; name: string; result: string }> = [];

      for (const call of pendingCalls) {
        if (controller.signal.aborted) {
          throw new Error('TASK_CANCELLED');
        }

        const parsedArgs =
          typeof call.arguments === 'string'
            ? (() => {
                try {
                  return JSON.parse(call.arguments) as Record<string, unknown>;
                } catch {
                  return { raw: call.arguments };
                }
              })()
            : ((call.arguments ?? {}) as Record<string, unknown>);

        await pushStep(
          makeStep(++stepCounter, 'tool_call', `Tool: ${call.name}`, JSON.stringify(parsedArgs, null, 2), {
            toolName: call.name,
            toolArgs: parsedArgs,
          })
        );

        let toolResult: Record<string, unknown>;
        try {
          toolResult = await executeOpenManusTool(call.name, parsedArgs, {
            projectId: project?.id,
            onChart: (chart) => {
              charts.push(chart);
              params.onEvent({ type: 'chart', chart });
            },
            onTerminated: (summary) => {
              terminatedByTool = true;
              finalSummary = summary;
            },
          });

          if (call.name === 'str_replace_editor' && toolResult.ok) {
            filesModified = true;
            if (project) {
              params.onEvent({ type: 'files_changed', projectId: project.id });
            }
          }
        } catch (toolErr) {
          toolResult = { ok: false, error: sanitizeErrorMessage(toolErr) };
        }

        await pushStep(
          makeStep(
            ++stepCounter,
            'tool_result',
            `Result: ${call.name}`,
            JSON.stringify(toolResult, null, 2).slice(0, 1500),
            { toolName: call.name }
          )
        );

        resultSteps.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(toolResult),
        });
      }

      if (terminatedByTool) {
        // Run one concise final wrap-up turn if model hasn't produced final output_text yet
        if (!accumulatedText) {
          const wrapUp = await ai.interactions.create({
            model: settings.activeModel,
            previous_interaction_id: currentInteractionId,
            input: resultSteps as never,
            system_instruction: systemInstruction,
            tools: tools as never,
          });
          accumulatedText = wrapUp.output_text || finalSummary;
        }
        break;
      }

      nextInput = resultSteps;
    }

    const finalText = accumulatedText.trim() || finalSummary || 'Task execution finished.';
    const sources = Array.from(sourcesMap.values());
    if (sources.length > 0) {
      params.onEvent({ type: 'sources', sources });
    }

    if (finalText) {
      params.onEvent({ type: 'delta', text: finalText });
      await pushStep(makeStep(++stepCounter, 'output', 'Final Response', finalText.slice(0, 1000)));
    }

    task.status = 'completed';
    task.completedAt = new Date().toISOString();
    task.durationMs = Date.now() - startedMs;
    task.summary = finalSummary || finalText.slice(0, 260);
    await store.saveTask(task);

    if (filesModified && project) {
      await store.updateProject(project.id, {});
    }

    await store.addNotification({
      title: 'Task Completed',
      message: `${task.title} (${Math.round((task.durationMs || 0) / 100) / 10}s)`,
      level: 'success',
    });

    params.onEvent({ type: 'completed', task, finalText });
    return task;
  } catch (err) {
    const msg = sanitizeErrorMessage(err);
    if (msg === 'TASK_CANCELLED' || controller.signal.aborted) {
      task.status = 'cancelled';
      task.completedAt = new Date().toISOString();
      task.durationMs = Date.now() - startedMs;
      task.summary = 'Task stopped by user.';
      await store.saveTask(task);
      await pushStep(makeStep(++stepCounter, 'status', 'Cancelled', 'Execution stopped by user request.'));
      params.onEvent({ type: 'cancelled', task });
      return task;
    }

    task.status = 'failed';
    task.completedAt = new Date().toISOString();
    task.durationMs = Date.now() - startedMs;
    task.error = msg;
    await store.saveTask(task);
    await pushStep(makeStep(++stepCounter, 'error', 'Execution Error', msg));

    await store.addNotification({
      title: 'Task Failed',
      message: msg.slice(0, 120),
      level: 'error',
    });

    params.onEvent({ type: 'error', task, error: msg });
    return task;
  } finally {
    activeTaskControllers.delete(taskId);
  }
}

async function runExternalOpenAICompatibleTask(ctx: {
  params: RunAgentParams;
  task: AgentTask;
  settings: ReturnType<typeof store.getSettings>;
  projectFramework?: string;
  controller: AbortController;
  startedMs: number;
  pushStep: (step: TaskStep) => Promise<void>;
  onFilesChanged: () => void;
  onChart: (chart: ChartSpec) => void;
}): Promise<AgentTask> {
  const { params, task, settings, controller, startedMs, pushStep } = ctx;
  const provider = settings.activeProvider;
  let endpoint = '';
  let apiKey = '';

  if (provider === 'groq') {
    endpoint = 'https://api.groq.com/openai/v1/chat/completions';
    apiKey = process.env.GROQ_API_KEY?.trim() || '';
    if (!apiKey) throw new Error('GROQ_API_KEY is not configured in server environment variables.');
  } else if (provider === 'openai') {
    const base = (process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
    endpoint = `${base}/chat/completions`;
    apiKey = process.env.OPENAI_API_KEY?.trim() || '';
    if (!apiKey) throw new Error('OPENAI_API_KEY is not configured in server environment variables.');
  } else if (provider === 'ollama') {
    const base = process.env.OLLAMA_BASE_URL?.trim().replace(/\/+$/, '');
    if (!base) throw new Error('OLLAMA_BASE_URL is not configured in server environment variables.');
    endpoint = `${base}/v1/chat/completions`;
    apiKey = 'ollama';
  }

  const systemPrompt = buildSystemInstruction(params.flowType, params.projectId, ctx.projectFramework);
  const fnTools = getOpenManusFunctionTools(Boolean(params.projectId)).map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: params.prompt },
  ];

  let stepCounter = 0;
  let finalText = '';
  const maxSteps = Math.max(1, Math.min(12, settings.maxAgentSteps || 8));

  for (let i = 0; i < maxSteps; i++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: settings.activeModel,
        messages,
        tools: fnTools,
      }),
    });

    if (!res.ok) {
      throw new Error(`${provider} endpoint error HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
        };
      }>;
    };

    const msg = json.choices?.[0]?.message;
    if (!msg) break;

    if (msg.content) {
      finalText = msg.content;
    }

    const toolCalls = msg.tool_calls ?? [];
    if (toolCalls.length === 0) break;

    messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: toolCalls });

    for (const tc of toolCalls) {
      const fnName = tc.function.name;
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
      } catch {
        parsedArgs = {};
      }
      await pushStep(
        makeStep(++stepCounter, 'tool_call', `Tool: ${fnName}`, JSON.stringify(parsedArgs, null, 2), {
          toolName: fnName,
          toolArgs: parsedArgs,
        })
      );
      const out = await executeOpenManusTool(fnName, parsedArgs, {
        projectId: params.projectId,
        onChart: ctx.onChart,
      });
      if (fnName === 'str_replace_editor' && out.ok) {
        ctx.onFilesChanged();
      }
      await pushStep(makeStep(++stepCounter, 'tool_result', `Result: ${fnName}`, JSON.stringify(out, null, 2).slice(0, 1500)));
      messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(out) });
    }
  }

  finalText = finalText.trim() || 'Completed.';
  params.onEvent({ type: 'delta', text: finalText });
  task.status = 'completed';
  task.completedAt = new Date().toISOString();
  task.durationMs = Date.now() - startedMs;
  task.summary = finalText.slice(0, 260);
  await store.saveTask(task);
  params.onEvent({ type: 'completed', task, finalText });
  return task;
}
