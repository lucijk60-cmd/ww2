import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  Send,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { api, runAgentStream } from '../lib/api';
import type {
  AgentFlowType,
  ChartSpec,
  ChatMessage,
  CitationSource,
  Conversation,
  Project,
  TaskStep,
} from '../types/openmanus';
import { ChartBlock, MarkdownRenderer } from './MarkdownRenderer';
import { formatTimestamp } from './StatusLabel';

interface AssistantViewProps {
  projects: Project[];
  pendingQuickPrompt: string | null;
  onConsumeQuickPrompt: () => void;
  onDataChanged: () => void;
}

export function AssistantView({
  projects,
  pendingQuickPrompt,
  onConsumeQuickPrompt,
  onDataChanged,
}: AssistantViewProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [flowType, setFlowType] = useState<AgentFlowType>('manus_general');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [attachments, setAttachments] = useState<Array<{ name: string; size: number; mimeType: string; text: string }>>([]);

  const [isStreaming, setIsStreaming] = useState(false);
  const [liveSteps, setLiveSteps] = useState<TaskStep[]>([]);
  const [liveText, setLiveText] = useState('');
  const [liveCharts, setLiveCharts] = useState<ChartSpec[]>([]);
  const [liveSources, setLiveSources] = useState<CitationSource[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [expandedStepsMsg, setExpandedStepsMsg] = useState<Record<string, boolean>>({});
  const [showMobileHistory, setShowMobileHistory] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = async () => {
    try {
      const { conversations: list } = await api.listConversations();
      setConversations(list);
      if (!activeConvId && list.length > 0) {
        setActiveConvId(list[0].id);
      }
    } catch {
      // Ignore transient load error
    }
  };

  useEffect(() => {
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    api
      .listMessages(activeConvId)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveSteps, liveText]);

  useEffect(() => {
    if (pendingQuickPrompt && !isStreaming) {
      const promptToRun = pendingQuickPrompt;
      onConsumeQuickPrompt();
      void executePrompt(promptToRun, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuickPrompt]);

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setErrorMsg(null);
    setShowMobileHistory(false);
  };

  const handleDeleteConversation = async (id: string) => {
    await api.deleteConversation(id);
    if (activeConvId === id) {
      setActiveConvId(null);
      setMessages([]);
    }
    await loadConversations();
  };

  const handleFileAttach = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const next: Array<{ name: string; size: number; mimeType: string; text: string }> = [];
    for (const f of Array.from(fileList).slice(0, 3)) {
      if (f.size > 200_000) {
        setErrorMsg(`Attachment "${f.name}" exceeds 200 KB text context limit.`);
        continue;
      }
      const text = await f.text();
      next.push({
        name: f.name,
        size: f.size,
        mimeType: f.type || 'text/plain',
        text: text.slice(0, 8000),
      });
    }
    setAttachments((prev) => [...prev, ...next].slice(0, 4));
    e.target.value = '';
  };

  const executePrompt = async (promptText: string, forceNewConv = false) => {
    if (!promptText.trim() || isStreaming) return;
    setErrorMsg(null);
    setIsStreaming(true);
    setLiveSteps([]);
    setLiveText('');
    setLiveCharts([]);
    setLiveSources([]);
    setActiveTaskId(null);

    const targetConvId = forceNewConv ? undefined : activeConvId || undefined;
    const optimisticUserMsg: ChatMessage = {
      id: `local_${Date.now()}`,
      conversationId: targetConvId || 'pending',
      role: 'user',
      content: promptText,
      createdAt: new Date().toISOString(),
      attachments: attachments.map((a) => ({ name: a.name, size: a.size, mimeType: a.mimeType })),
    };

    if (forceNewConv) {
      setActiveConvId(null);
      setMessages([optimisticUserMsg]);
    } else {
      setMessages((prev) => [...prev, optimisticUserMsg]);
    }

    const attachmentsSummary =
      attachments.length > 0
        ? attachments.map((a) => `--- File: ${a.name} ---\n${a.text}`).join('\n\n')
        : undefined;
    const attachmentsMeta = attachments.map((a) => ({ name: a.name, size: a.size, mimeType: a.mimeType }));
    setAttachments([]);

    const controller = new AbortController();
    abortRef.current = controller;
    let resolvedConvId = targetConvId;

    try {
      await runAgentStream(
        {
          prompt: promptText,
          flowType,
          projectId: selectedProjectId || undefined,
          conversationId: targetConvId,
          createConversation: !targetConvId,
          attachmentsSummary,
          attachments: attachmentsMeta,
        },
        {
          onConversation: (convId) => {
            resolvedConvId = convId;
            setActiveConvId(convId);
          },
          onTaskCreated: (task) => {
            setActiveTaskId(task.id);
          },
          onStep: (step) => {
            setLiveSteps((prev) => [...prev, step]);
          },
          onDelta: (text) => {
            setLiveText(text);
          },
          onChart: (chart) => {
            setLiveCharts((prev) => [...prev, chart]);
          },
          onSources: (sources) => {
            setLiveSources(sources);
          },
          onCompleted: () => {
            setIsStreaming(false);
            setLiveSteps([]);
            setLiveText('');
            setLiveCharts([]);
            setLiveSources([]);
            setActiveTaskId(null);
            if (resolvedConvId) {
              api.listMessages(resolvedConvId).then((r) => setMessages(r.messages)).catch(() => {});
            }
            void loadConversations();
            onDataChanged();
          },
          onCancelled: () => {
            setIsStreaming(false);
            setActiveTaskId(null);
            onDataChanged();
          },
          onError: (err) => {
            setErrorMsg(err);
            setIsStreaming(false);
            setActiveTaskId(null);
            if (resolvedConvId) {
              api.listMessages(resolvedConvId).then((r) => setMessages(r.messages)).catch(() => {});
            }
            onDataChanged();
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Streaming failed.');
      }
      setIsStreaming(false);
      setActiveTaskId(null);
    }
  };

  const handleStop = async () => {
    abortRef.current?.abort();
    if (activeTaskId) {
      await api.cancelTask(activeTaskId).catch(() => {});
    }
    setIsStreaming(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;
    const text = input.trim();
    setInput('');
    void executePrompt(text, false);
  };

  const handleCopyMessage = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="max-w-7xl mx-auto h-[calc(100vh-7.5rem)] flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
      {/* Conversation History Sidebar */}
      <aside
        className={`${
          showMobileHistory ? 'fixed inset-y-0 left-0 z-50 w-72 shadow-xl' : 'hidden'
        } md:static md:flex md:w-64 flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] shrink-0`}
      >
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleNewConversation}
            className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setShowMobileHistory(false)}
            className="md:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations.length === 0 ? (
            <div className="p-3 text-xs text-slate-500 dark:text-slate-400 text-center">
              No saved conversations yet.
            </div>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                  activeConvId === conv.id
                    ? 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-medium'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveConvId(conv.id);
                    setShowMobileHistory(false);
                  }}
                  className="flex-1 text-left truncate cursor-pointer"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteConversation(conv.id)}
                  className="opacity-70 hover:opacity-100 p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  aria-label="Delete conversation"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Chat Canvas */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Controls Toolbar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#172033]">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowMobileHistory(true)}
              className="md:hidden px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              History
            </button>
            <select
              value={flowType}
              onChange={(e) => setFlowType(e.target.value as AgentFlowType)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-xs font-medium text-slate-800 dark:text-slate-200"
              aria-label="Agent flow"
            >
              <option value="manus_general">Manus General Agent</option>
              <option value="data_analysis">Data Analysis & Charts</option>
            </select>

            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[200px]"
              aria-label="Mount workspace project"
            >
              <option value="">No Mounted Project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Workspace: {p.name}
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            Tool-call loop & grounding active
          </span>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {messages.length === 0 && !isStreaming ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                OpenManus Agent Ready
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Ask questions, mount a project workspace to inspect or edit files with <code className="font-mono">str_replace_editor</code>, or switch to Data Analysis to generate charts.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-3xl w-full sm:w-auto rounded-xl px-4 py-3 border ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white border-indigo-500'
                      : 'bg-slate-50 dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="space-y-1.5">
                      <p className="text-sm whitespace-pre-wrap break-words">{msg.content}</p>
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="text-xs text-indigo-100 pt-1">
                          Attached: {msg.attachments.map((a) => a.name).join(', ')}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {msg.steps && msg.steps.length > 0 && (
                        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0B1020]">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStepsMsg((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                            }
                            className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Wrench className="w-3.5 h-3.5 text-cyan-500" />
                              Agent Execution Trace ({msg.steps.length} steps)
                            </span>
                            {expandedStepsMsg[msg.id] ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {expandedStepsMsg[msg.id] && (
                            <div className="px-3 pb-3 pt-1 space-y-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                              {msg.steps.map((s) => (
                                <div key={s.id} className="space-y-0.5">
                                  <div className="font-medium text-slate-800 dark:text-slate-200">
                                    {s.stepNumber}. {s.title}
                                  </div>
                                  <pre className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-pre-wrap break-words">
                                    {s.detail}
                                  </pre>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {msg.error ? (
                        <div className="text-sm text-rose-600 dark:text-rose-400">{msg.error}</div>
                      ) : (
                        <MarkdownRenderer content={msg.content} />
                      )}

                      {msg.charts?.map((chart, cIdx) => (
                        <ChartBlock key={cIdx} chart={chart} />
                      ))}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Sources</div>
                          <div className="flex flex-col gap-1">
                            {msg.sources.map((src, idx) => (
                              <a
                                key={idx}
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 hover:underline truncate"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate">{src.title || src.url}</span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                        <span className="tabular-nums">{formatTimestamp(msg.createdAt)}</span>
                        {msg.content && (
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {copiedMsgId === msg.id ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy response'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {/* Live Streaming Panel */}
          {isStreaming && (
            <div className="max-w-3xl rounded-xl p-4 border border-cyan-500/40 bg-slate-50 dark:bg-[#111827] space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-cyan-600 dark:text-cyan-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>OpenManus executing...</span>
              </div>
              {liveSteps.length > 0 && (
                <div className="space-y-1.5 text-xs border-t border-slate-200 dark:border-slate-800 pt-2">
                  {liveSteps.map((s) => (
                    <div key={s.id} className="text-slate-600 dark:text-slate-300">
                      <span className="font-mono text-slate-400 mr-1.5">[{s.stepNumber}]</span>
                      <span className="font-medium">{s.title}</span>
                    </div>
                  ))}
                </div>
              )}
              {liveCharts.map((c, idx) => (
                <ChartBlock key={idx} chart={c} />
              ))}
              {liveText && <MarkdownRenderer content={liveText} />}
              {liveSources.length > 0 && (
                <div className="text-xs text-slate-500">
                  {liveSources.length} web source(s) referenced
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400">
              {errorMsg}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <form onSubmit={handleSubmit} className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-2">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs">
              {attachments.map((att, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-slate-700 dark:text-slate-200"
                >
                  <span>{att.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.json,.js,.ts,.tsx,.py,.html,.css,.csv"
              onChange={handleFileAttach}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isStreaming}
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0"
              title="Attach text/code context"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (input.trim() && !isStreaming) {
                    const text = input.trim();
                    setInput('');
                    void executePrompt(text, false);
                  }
                }
              }}
              placeholder="Message OpenManus... (Shift+Enter for new line)"
              className="flex-1 min-w-0 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1020] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-medium cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
