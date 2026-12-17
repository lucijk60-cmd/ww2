# OpenManus AI Workspace

A full-stack AI agent workspace built with React 19, Tailwind CSS v4, Express, TypeScript, and the `@google/genai` Interactions API.

## Architecture Mapping

This workspace translates the core OpenManus modular architecture into a production-ready Node.js + TypeScript web platform:

- `server.ts` — Express server, security middleware, SSE streaming, Vite dev middleware, and static production serving.
- `server/openmanus/manus_agent.ts` — Think-Act tool-calling loop (`ManusAgent`, `ToolCall` loop, `MultiAgentFlow`, cancellation support).
- `server/openmanus/tool_collection.ts` — Sandboxed `str_replace_editor`, `list_workspace_files`, `run_project_check`, `create_chart`, and `terminate` tools combined with Gemini Search Grounding and URL Context.
- `server/openmanus/llm.ts` — Server-side `@google/genai` client (`ai.interactions.create`) plus optional server-configured Groq, OpenAI-compatible, and Ollama adapters.
- `server/openmanus/browser_adapter.ts` — Runtime Playwright/Chromium availability check, SSRF-protected public URL inspector, confirmation gate, and audit logs.
- `server/openmanus/mcp_a2a.ts` — Registered MCP tool metadata and A2A agent card.
- `server/tools/filesystem.ts` & `server/tools/command_runner.ts` — Path-traversal-safe project file CRUD, search, ZIP export, and allowlisted syntax/build/test checks.
- `server/db/store.ts` — Environment-driven persistence (`DATABASE_URL` PostgreSQL in production, atomic `.openmanus-data/state.json` locally).

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables in `.env` (see `.env.example`):
   ```bash
   GEMINI_API_KEY="your_gemini_api_key"
   PORT=3000
   ```
3. Start development server:
   ```bash
   npm run dev
   ```
4. Type-check and build for production:
   ```bash
   npm run lint
   npm run build
   ```

## Render Deployment

1. Push the repository to GitHub.
2. Create a Blueprint on Render using `render.yaml` (provisions the Node web service and a Render PostgreSQL database).
3. Set `GEMINI_API_KEY` and `ALLOWED_ORIGINS` (your Render URL) in the Render Dashboard environment variables.
4. Render runs `npm install && npm run build` and starts with `npm start` (`node server.ts`), probing `/api/health`.

### Known Limitations on Render Free Tier

- **Ephemeral Disk**: Task history, conversations, settings, and project metadata persist in PostgreSQL (`DATABASE_URL`), while generated files in `.openmanus-workspaces/` reside on ephemeral container storage unless exported as ZIP or backed by a Render Persistent Disk.
- **Browser Automation**: Render Free containers do not bundle Chromium; interactive Playwright sessions report as unavailable until deployed on a container with Chromium/Playwright installed.
- **Service Sleep**: Free services sleep after 15 minutes of inactivity.

## Core API Endpoints

- `GET /api/health` — Service health, DB mode, model, and Playwright status
- `GET /api/config`, `PATCH /api/config` — Workspace settings
- `GET /api/dashboard` — Aggregated task metrics, recent projects, and tasks
- `GET /api/providers`, `POST /api/providers/test` — Provider readiness and live connection check
- `GET/POST/PATCH/DELETE /api/projects` — Project lifecycle
- `GET/PUT/DELETE /api/projects/:id/file(s)`, `/search`, `/download`, `/export-zip`, `/check`, `/preview/*` — Sandboxed workspace operations
- `POST /api/agent/run` — SSE-streamed OpenManus agent execution
- `GET /api/tasks`, `POST /api/tasks/:id/cancel`, `DELETE /api/tasks/:id` — Persistent task history & cancellation
- `GET /api/browser/status`, `POST /api/browser/inspect`, `POST /api/browser/action` — Browser adapter & URL inspector
