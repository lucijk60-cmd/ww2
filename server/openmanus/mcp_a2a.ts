import type { A2AAgentCard, McpToolInfo } from '../../src/types/openmanus.ts';

export const OPENMANUS_MCP_TOOLS: McpToolInfo[] = [
  {
    name: 'str_replace_editor',
    description: 'Create, inspect, or perform exact string replacement edits on files inside the active project sandbox.',
    category: 'filesystem',
    parameters: ['command', 'path', 'file_text', 'old_str', 'new_str'],
  },
  {
    name: 'list_workspace_files',
    description: 'List files and directories inside the active project workspace with size metadata.',
    category: 'filesystem',
    parameters: ['sub_dir'],
  },
  {
    name: 'run_project_check',
    description: 'Validate HTML references, JSON formatting, CSS braces, and JS syntax/tests using sandboxed allowlisted checks.',
    category: 'execution',
    parameters: ['mode'],
  },
  {
    name: 'google_search',
    description: 'Built-in Gemini Search Grounding for live web research and source citations.',
    category: 'search',
    parameters: ['query'],
  },
  {
    name: 'url_context',
    description: 'Built-in Gemini URL context inspection for public web pages.',
    category: 'search',
    parameters: ['url'],
  },
  {
    name: 'create_chart',
    description: 'Emit structured bar, line, or pie chart visualization specifications for Data Analysis flows.',
    category: 'visualization',
    parameters: ['title', 'type', 'xLabel', 'yLabel', 'data'],
  },
  {
    name: 'terminate',
    description: 'Signal task completion with final status and concise execution summary.',
    category: 'control',
    parameters: ['status', 'summary'],
  },
];

export const OPENMANUS_A2A_CARD: A2AAgentCard = {
  name: 'OpenManus AI Workspace Agent',
  version: '1.0.0',
  description:
    'Multi-step Think-Act tool-calling agent implementing ManusAgent, ToolCallLoop, Website Builder, Software Developer, and Data Analysis flows.',
  protocol: 'A2A / MCP Compatible Adapter',
  capabilities: [
    'Multi-step tool calling',
    'Sandboxed project file editing (str_replace_editor)',
    'Allowlisted syntax & build validation',
    'Search & URL grounding citations',
    'Structured chart visualization',
    'SSE live task streaming & cancellation',
  ],
  flows: ['manus_general', 'website_builder', 'software_developer', 'data_analysis'],
};
