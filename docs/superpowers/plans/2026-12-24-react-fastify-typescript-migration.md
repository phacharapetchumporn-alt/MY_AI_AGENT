# React + Vite + Fastify + TypeScript Migration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans to implement this plan task by task. Use superpowers:subagent-driven-development only if the user explicitly authorizes subagents. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the dashboard to React and the backend to Fastify, both in TypeScript, with no loss of existing features and with the known security gaps closed.

**Architecture:** One npm package with `client/`, `server/` and `shared/`. The backend moves first, behind the current HTTP contract, so the legacy UI works as a regression check. The React client is then built on the Vite dev server while the legacy UI stays available on port 3000 until the cutover in Task 9.

**Tech Stack:** Node 24, TypeScript 7, Fastify 5, React 19, Vite 8, Three.js with React Three Fiber, `node:test` (server), Vitest with Testing Library (client).

**Spec:** No separate spec exists. Requirements are the current behavior of `app.js`, `index.html` and `server/`, the decisions below, and `todo.md`.

## Global Constraints

- `engines.node` is `>=24.15`, the minimum Node 24 release that `jsdom` 31 supports. The server runs TypeScript directly with `node server/index.ts`; there is no server build step. Use erasable syntax only (no `enum`, no parameter properties) and `.ts` extensions in relative imports.
- Runtime dependencies are limited to `fastify`, `@fastify/static`, `react`, `react-dom`, `three`, `@react-three/fiber` and `@react-three/drei`.
- Dev dependencies are limited to `typescript`, `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react`, `@types/node@24`, `@types/react`, `@types/react-dom` and `@types/three`.
- Pin `react` and `react-dom` to `~19.3`, because `@react-three/fiber` 9.8 requires `<19.4`.
- Routes, status codes, JSON shapes and SSE event names stay the same, except where Tasks 2-4 state a change. Errors are always `{ "error": string }`.
- Keep the `ai_command_center_state_v1` localStorage key and payload `{ nextId, agents, connections }`, so saved agents survive.
- Tests use demo mode or a stubbed `fetch`. Never call a paid provider.
- Do not read or edit `.env`. The user updates `.env.example` with the variables added in Task 4.
- UI work includes hover, `:active` and `:focus-visible` states, 100-300ms transitions, and `prefers-reduced-motion` support. Do not use `transition: all` in new CSS.
- Do not stage, commit, branch or push unless the user asks. Each task ends with a diff review instead.
- `todo.md` tracks overall status. After Task N passes its checks, check off Task 4.5.N there; the checkboxes in this plan track the steps.
- Phase 5 features, databases, authentication, Tailwind and a mobile drawer are out of scope.

## Review Focus

1. The SSE update for a job arrives before the `POST /api/build` response: the older response must not overwrite newer progress (Task 7).
2. SSE disconnects during a build: after reconnecting, the UI must fetch the job and show its real status (Task 7).
3. The server shuts down while a dashboard is open: it must close SSE connections and exit (Task 2).
4. Saved localStorage data is corrupt or refers to deleted agents: the app must load without crashing (Task 5).
5. WebGL is unavailable: the network view shows a fallback and the other views still work (Task 8).

## File Structure

| Path | Responsibility |
|---|---|
| `shared/types.ts` | API, SSE and job types used by both sides |
| `server/index.ts` | Entry point: load config, listen, handle shutdown |
| `server/app.ts` | `buildApp(config)`: plugins, hooks, error handler, routes |
| `server/routes/{api,events,preview}.ts` | One Fastify plugin per route group |
| `server/security.ts` | Host and Origin checks, preview CSP |
| `server/{config,sandbox,llm,orchestrator}.ts` | Ported logic |
| `client/src/App.tsx` | Layout, active view, providers |
| `client/src/store/agentStore.ts` | Agent CRUD, connections, persistence |
| `client/src/api/{client,useServerEvents}.ts` | HTTP calls and the SSE subscription |
| `client/src/features/{network,agents,builder,flows,logs,metrics}/` | One folder per screen area |
| `client/src/components/` | `Modal`, `Toast`, `Sidebar`, `TopBar` |
| `Dockerfile`, `compose.yaml`, `.dockerignore` | Container build and one-command run |
| `tests/server/*.test.ts` | Server tests |
| `client/src/**/*.test.ts(x)` | Client tests, next to the code |

---

## Part A: Backend

### Task 1: TypeScript baseline

Convert to TypeScript and ESM while keeping `node:http`, so language changes and framework changes fail separately.

**Files:**
- Create: `tsconfig.server.json`, `shared/types.ts`
- Rename and convert: `server/*.js` to `server/*.ts`, `tests/server.test.js` to `tests/server/server.test.ts`
- Modify: `package.json`

**Interfaces:**
- Produces, in `shared/types.ts`:

```ts
export type Provider = 'demo' | 'gemini' | 'openai';
export type StageName = 'captain' | 'nova' | 'atlas' | 'sherlock';
export type StageState = 'pending' | 'working' | 'completed' | 'warning' | 'failed';
export type JobStatus = 'queued' | 'running' | 'completed' | 'completed_with_issues' | 'failed';
export interface QaIssue { severity: 'warn' | 'error'; file: string; message: string }
export interface QaResult { passed: boolean; checks: string[]; issues: QaIssue[] }
export interface Job {
  id: string; projectId: string; projectName: string; prompt: string;
  provider: Provider; model: string | null; status: JobStatus; stage: StageName | 'done';
  stages: Record<StageName, StageState>; summary: string; previewUrl: string | null;
  qa: QaResult | null; fileCount: number; error: string | null; createdAt: string; updatedAt: string;
}
export interface ProjectMeta {
  id: string; name: string; prompt: string; summary: string; provider: Provider; model: string;
  fileCount: number; files: { path: string; bytes: number }[]; previewUrl: string; createdAt: string;
}
export interface ProjectFile { path: string; content: string; bytes: number }
export interface Health { status: 'ok'; provider: Provider; model: string; generatedDir: string }
export interface LogEvent {
  time: string; level: 'info' | 'success' | 'warn' | 'error' | 'debug';
  source: string; message: string; jobId: string | null; timestamp: string;
}
export interface AgentStatusEvent { agentRole: string; status: 'active' | 'error'; detail: string; timestamp: string }
```

- `server/config.ts` exports `interface AppConfig` (the current `getConfig()` fields) and `getConfig(): AppConfig`.

- [ ] **Step 1:** Run `npm test`. Expected: 6 pass. This is the baseline.
- [ ] **Step 2:** Install `typescript` and `@types/node@24`. In `package.json` set `"type": "module"`, `engines.node` to `>=24.15`, `start` to `node server/index.ts`, `dev:server` to `node --watch server/index.ts`, `test:server` to `node --test "tests/server/*.test.ts"`, and `typecheck` to `tsc -p tsconfig.server.json`.
- [ ] **Step 3:** Create `tsconfig.server.json` with `strict`, `noEmit`, `module: "nodenext"`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax` and `types: ["node"]`, including `server`, `shared` and `tests/server`.
- [ ] **Step 4:** Convert the test imports to ESM first and run `npm run test:server`. Expected: FAIL, because the `.ts` modules do not exist.
- [ ] **Step 5:** Convert the five server files. Replace `__dirname` with `import.meta.dirname` and `require.main === module` with `import.meta.main`. Do not change logic.
- [ ] **Step 6:** Run `npm run test:server` and `npm run typecheck`. Expected: 6 pass, no type errors.
- [ ] **Step 7:** Run `npm start`, make a demo build in the legacy UI, then review `git diff`.

### Task 2: Fastify

**Files:**
- Create: `server/app.ts`, `server/routes/api.ts`, `server/routes/events.ts`, `server/routes/preview.ts`
- Modify: `server/index.ts`, `server/orchestrator.ts`, `tests/server/server.test.ts`

**Interfaces:**
- Consumes: `AppConfig`, `BuildOrchestrator`
- Produces: `buildApp(config: AppConfig): Promise<FastifyInstance>`; `BuildOrchestrator.closeClients(): void`, which ends every SSE response

- [ ] **Step 1:** Change the end-to-end test to use `buildApp`. Keep every existing assertion, and keep the raw `http.request` traversal test because other clients normalize the URL. Add these tests:
  - `oversized body returns 413`: a body over 102400 bytes returns 413 with a string `error`.
  - `malformed JSON returns 400`: same error shape.
  - `unknown job returns 404`: body is `{ error: 'Job not found' }`.
  - `unexpected errors return 500 without details`: an orchestrator method stubbed to throw `new Error('secret detail')` returns 500 and `{ error: 'Internal server error' }`.
  - `close() finishes with an open SSE client`: `app.close()` resolves within 2 seconds.
- [ ] **Step 2:** Run `npm run test:server`. Expected: FAIL, `buildApp` is missing.
- [ ] **Step 3:** Install `fastify` and implement `buildApp` with `bodyLimit: config.maxRequestBytes`. The error handler returns the message for errors with `statusCode < 500` and a generic message otherwise.
- [ ] **Step 4:** Port the API routes with JSON schemas. `POST /api/build` accepts `{ prompt: string, projectName?: string }`; the orchestrator keeps the empty and maximum-length checks. Return 202 as before.
- [ ] **Step 5:** Port SSE with `reply.hijack()` and `reply.raw`, keeping the current headers and `connected` event. Call `closeClients()` in a `preClose` hook.
- [ ] **Step 6:** Port `/preview/:projectId` (302) and `/preview/:projectId/*`. Path errors from `resolveSafePath` return 400. Serve the three legacy dashboard files from the existing allowlist.
- [ ] **Step 7:** Make `server/index.ts` close the app on `SIGINT` and `SIGTERM`.
- [ ] **Step 8:** Run `npm run test:server` and `npm run typecheck`, repeat the legacy UI demo build, then review the diff.

### Task 3: Request and preview isolation

**Files:**
- Create: `server/security.ts`, `tests/server/security.test.ts`
- Modify: `server/app.ts`, `server/routes/preview.ts`, `server/config.ts`

**Interfaces:**
- Produces: `registerRequestGuards(app: FastifyInstance, config: AppConfig): void`, `PREVIEW_CSP: string`, `AppConfig.allowedHosts: string[]`

Rules:
- The Host hostname must be `127.0.0.1`, `localhost`, `[::1]` or listed in `ALLOWED_HOSTS` (comma-separated, default empty); otherwise return 403. This blocks DNS rebinding.
- For methods other than GET and HEAD, an `Origin` header must match the request's own host and port; otherwise return 403. `Origin: null` is rejected. Requests with no `Origin`, such as curl, are allowed.
- Only `application/json` bodies are accepted. Remove Fastify's default `text/plain` parser so other types return 415.
- `PREVIEW_CSP` is `sandbox allow-scripts allow-forms allow-modals; default-src 'self' 'unsafe-inline' data: https:; connect-src https:; frame-ancestors 'self'`.

- [ ] **Step 1:** Write one test per row:

| Request | Expected |
|---|---|
| `POST /api/build`, `Origin: https://evil.example` | 403, and no job is created |
| `POST /api/build`, `Origin: null` | 403 |
| `POST /api/build`, matching Origin | 202 |
| `POST /api/build`, no Origin | 202 |
| `POST /api/build`, `Content-Type: text/plain` | 415 |
| `GET /api/projects`, `Host: evil.example` | 403 |
| `GET /preview/<id>/` | CSP equals `PREVIEW_CSP` and has no `allow-same-origin` |

- [ ] **Step 2:** Run `npm run test:server`. Expected: the new rejection and CSP tests FAIL.
- [ ] **Step 3:** Implement the guards in an `onRequest` hook, and use `PREVIEW_CSP` in the preview route.
- [ ] **Step 4:** Run the tests and type check. Expected: PASS.
- [ ] **Step 5:** In a real browser, use "Open Preview" on a demo project. Confirm its styles and scripts load, `localStorage` access throws, and `fetch('/api/projects')` is blocked. Generated sites that need `localStorage` will not persist data in preview; this is the accepted cost of isolation.
- [ ] **Step 6:** Review the diff. Ask the user whether to authorize an independent review of this task, since it controls access.

### Task 4: LLM defaults and limits

**Files:**
- Modify: `server/config.ts`, `server/llm.ts`, `server/orchestrator.ts`
- Test: `tests/server/llm.test.ts`

**Interfaces:**
- Produces: `AppConfig.llmTimeoutMs` (`LLM_TIMEOUT_MS`, default `120000`) and `AppConfig.maxConcurrentBuilds` (`MAX_CONCURRENT_BUILDS`, default `2`)

- [ ] **Step 1:** Write failing tests with a stubbed `fetch`:
  - `default Gemini model is gemini-3.5-flash-lite`, with `GEMINI_MODEL` unset during the test.
  - `provider call times out`: with `llmTimeoutMs: 20` and a `fetch` that settles only on abort, the job ends as `failed` with error `LLM request timed out`.
  - `build over the limit returns 429`: with the limit at 1 and one running job, the second request returns 429 and creates no job.
  - `a finished or failed build frees its slot`: the next request returns 202.
- [ ] **Step 2:** Run `npm run test:server`. Expected: the new tests FAIL.
- [ ] **Step 3:** Pass `AbortSignal.timeout(config.llmTimeoutMs)` to both provider calls. Count queued and running jobs in `startBuild`. Do not retry automatically, because a timed-out request may still be billed.
- [ ] **Step 4:** Run the tests and type check. Expected: PASS. Review the diff and give the user the three new variable names for `.env.example`: `ALLOWED_HOSTS`, `LLM_TIMEOUT_MS`, `MAX_CONCURRENT_BUILDS`.

---

## Part B: Frontend

### Task 5: Vite shell and agent store

**Files:**
- Create: `vite.config.ts`, `tsconfig.client.json`, `client/index.html`, `client/src/main.tsx`, `client/src/App.tsx`, `client/src/styles.css`, `client/src/components/{TopBar,Sidebar}.tsx`, `client/src/store/{agentStore,useAgents,mockAgents}.ts`
- Test: `client/src/store/agentStore.test.ts`, `client/src/App.test.tsx`
- Modify: `package.json`, `.gitignore`

**Interfaces:**
- Produces:

```ts
export type AgentStatus = 'active' | 'idle' | 'error' | 'maintenance';
export type AgentType = 'orchestrator' | 'processor' | 'analyzer' | 'generator' | 'guardian' | 'memory' | 'connector';
export interface Agent {
  id: string; name: string; role: string; type: AgentType; status: AgentStatus; model: string; description: string;
  stats: { cpu: number; memory: number; tasks: number; uptime: number; latency: number };
  position: { x: number; y: number; z: number }; createdAt: number;
}
export interface Connection { from: string; to: string }
export interface AgentSnapshot { agents: readonly Agent[]; connections: readonly Connection[] }
export type AgentInput = Pick<Agent, 'name' | 'role' | 'type' | 'status' | 'model' | 'description'> & { connectTo: string[] };
export interface AgentStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): AgentSnapshot;
  add(input: AgentInput): Agent;
  update(id: string, patch: Partial<Omit<Agent, 'id'>>): void;
  setConnections(id: string, targetIds: string[]): void;
  remove(id: string): void;
}
export function createAgentStore(storage: Storage): AgentStore;
export function useAgents(): AgentSnapshot; // useSyncExternalStore
export type ViewName = 'network' | 'agents' | 'builder' | 'flows' | 'logs';
```

- [ ] **Step 1:** Install the client dependencies except `three`, `@react-three/fiber`, `@react-three/drei` and `@types/three`. Configure Vite with root `client`, output `../dist/client`, port 5173 on `127.0.0.1`, and a proxy for `/api` and `/preview` to `http://127.0.0.1:3000`. Leave `changeOrigin` off so the Origin check still matches. Add `dist/` to `.gitignore`.
- [ ] **Step 2:** Add scripts `dev:client` (`vite`), `build` (`vite build`), `test:client` (`vitest run`) and `test` (`npm run test:server && npm run test:client`). Extend `typecheck` to include `tsconfig.client.json`.
- [ ] **Step 3:** Write failing store tests: first load has the 8 mock agents; a payload in the existing format loads unchanged; invalid JSON falls back to the mock agents; connections to missing agents are dropped; removing an agent removes its connections; a storage write that throws does not break `add`; snapshots change identity only when data changes.
- [ ] **Step 4:** Write a failing `App` test: selecting each navigation button shows its view and sets `aria-current="page"` on that button.
- [ ] **Step 5:** Run `npm run test:client`. Expected: FAIL.
- [ ] **Step 6:** Implement the store from `app.js:23-256`, and the shell from `index.html:15-115`. Copy `styles.css` to `client/src/styles.css`, keeping its class names.
- [ ] **Step 7:** Run `npm run test:client`, `npm run typecheck` and `npm run build`. Expected: PASS. Review the diff.

### Task 6: Agent management

**Files:**
- Create: `client/src/components/{Modal,Toast}.tsx`, `client/src/features/agents/{AgentList,AgentGrid,AgentDetail,AgentForm,DeleteAgentDialog}.tsx`, `client/src/features/agents/filterAgents.ts`
- Test: `client/src/features/agents/agents.test.tsx`

**Interfaces:**
- Consumes: `AgentStore`, `useAgents`
- Produces: `filterAgents(agents: readonly Agent[], status: AgentStatus | 'all', query: string): Agent[]`; `useToast(): (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void`; `Modal` with props `{ open: boolean; title: string; onClose(): void; children: ReactNode }`

- [ ] **Step 1:** Write failing tests: search matches name or role, ignoring case, and combines with the status filter; adding, editing and deleting an agent updates the list and grid; an empty name is rejected; `Escape` closes a dialog and returns focus to its opener; an agent named `<img src=x onerror=alert(1)>` is shown as text.
- [ ] **Step 2:** Run `npm run test:client`. Expected: FAIL.
- [ ] **Step 3:** Port `app.js:937-1105` and `app.js:1270-1467`. Build `Modal` on the native `<dialog>` element; stub `showModal` and `close` in the tests if jsdom lacks them. Do not use `dangerouslySetInnerHTML`.
- [ ] **Step 4:** Add the interaction states from Global Constraints to buttons, cards, dialogs and toasts.
- [ ] **Step 5:** Run the tests, type check and build. Compare with the legacy UI at 1440px and 1024px, then review the diff.

### Task 7: Builder, live events and dashboard panels

**Files:**
- Create: `client/src/api/{client,useServerEvents}.ts`, `client/src/features/builder/{BuilderView,BuildPipeline,ProjectList,ProjectPreview,CodeViewer}.tsx`, `client/src/features/builder/jobState.ts`, `client/src/features/{logs/LogsView,flows/FlowsView,metrics/MetricsPanel,metrics/ThroughputChart}.tsx`, `client/src/features/metrics/useSimulation.ts`
- Test: `client/src/features/builder/builder.test.tsx`, `client/src/features/builder/jobState.test.ts`, `client/src/features/logs/logs.test.tsx`

**Interfaces:**
- Consumes: all types in `shared/types.ts`, `useToast`, `AgentStore`
- Produces:

```ts
export const api: {
  health(): Promise<Health>;
  build(input: { prompt: string; projectName?: string }): Promise<Job>;
  job(id: string): Promise<Job>;
  projects(): Promise<ProjectMeta[]>;
  projectFiles(id: string): Promise<{ meta: ProjectMeta; files: ProjectFile[] }>;
};
export type JobSource = 'post' | 'event' | 'refetch';
export function mergeJob(current: Job | null, incoming: Job, source: JobSource): Job;
export function useServerEvents(handlers: {
  onConnected(): void; onLog(e: LogEvent): void; onAgentStatus(e: AgentStatusEvent): void; onJob(job: Job): void;
}): void;
```

`mergeJob` keeps `current` when it has the same id and either `source` is `post` or `incoming.updatedAt` is older. Otherwise it returns `incoming`.

- [ ] **Step 1:** Write failing tests with stubbed `fetch` and `EventSource`:
  - `a POST response does not overwrite newer SSE progress`
  - `reconnecting refetches an unfinished job`: a second `connected` event calls `api.job(id)` and shows the result.
  - `completion refreshes projects and selects the new one`, with exactly one toast.
  - `a server error is shown`: the 429 message appears and the build button is enabled again.
  - `an offline backend disables builds and shows the offline badge`
  - `the preview iframe sandbox is exactly allow-scripts allow-forms allow-modals`
  - `logs keep the newest 200 entries`
  - `unmount closes the EventSource`
- [ ] **Step 2:** Run `npm run test:client`. Expected: FAIL.
- [ ] **Step 3:** Port the Builder from `index.html:169-257` and `app.js:1629-1905`. Subscribe to SSE once, in `App`.
- [ ] **Step 4:** Port logs, flows, metrics, activity, the clock, the chart and the simulation from `app.js:985-1000`, `app.js:1108-1268` and `app.js:1469-1618`. Clear all timers on unmount. Label simulated flows, metrics and activity as "Simulated" so they are not mistaken for live data.
- [ ] **Step 5:** Run the tests, type check and build. With both dev servers running, complete a demo build, restart the backend and confirm that the UI reconnects. Review the diff.

### Task 8: 3D network

**Files:**
- Create: `client/src/features/network/{NetworkView,NetworkScene,AgentNode,ConnectionLine,CanvasControls,AgentTooltip}.tsx`, `client/src/features/network/isTap.ts`
- Test: `client/src/features/network/network.test.tsx`

**Interfaces:**
- Consumes: `useAgents`, `selectedAgentId: string | null`, `onSelect(id: string | null): void`
- Produces: default export `NetworkView`, loaded with `React.lazy`; `isTap(start: { x: number; y: number }, end: { x: number; y: number }): boolean`, true when the distance is at most 6px

- [ ] **Step 1:** Install `three`, `@react-three/fiber`, `@react-three/drei` and `@types/three`.
- [ ] **Step 2:** Write failing tests: `isTap` returns true at 6px and false at 7px; when WebGL is unavailable, the fallback message appears and navigation still works; each canvas control has an accessible name.
- [ ] **Step 3:** Run `npm run test:client`. Expected: FAIL.
- [ ] **Step 4:** Port the scene from `app.js:263-757`. Use drei `OrbitControls` with the existing distance, damping and rotation values. Animate through refs in `useFrame`, never through React state. Hide the tooltip on pointer out, pointer cancel and canvas leave.
- [ ] **Step 5:** Compare colors and brightness with the legacy scene and adjust the lights. Three.js changed its color management and light units after r128, so the old intensities will not look the same. Start with `<Canvas flat linear>`.
- [ ] **Step 6:** With reduced motion enabled, stop auto-rotation, node movement and flow particles by default.
- [ ] **Step 7:** Run the tests, type check and build. In a real browser, check mouse, touch emulation, resizing, and switching views 20 times without WebGL context warnings. Review the diff.

### Task 9: Cutover

**Files:**
- Modify: `server/app.ts`, `tests/server/server.test.ts`, `package.json`, `todo.md`
- Delete, only after user approval: root `app.js`, `index.html`, `styles.css`

- [ ] **Step 1:** Write failing server tests with a temporary client directory: `/` returns its `index.html`; a hashed asset returns the right MIME type; `/api/unknown` returns a JSON 404, not HTML; a missing client build returns 503 with `{ error: 'Client build not found. Run npm run build.' }`.
- [ ] **Step 2:** Install `@fastify/static`. Add `AppConfig.clientDir` (default `dist/client`), serve it at `/`, and remove the legacy allowlist.
- [ ] **Step 3:** Run `npm test`, `npm run typecheck`, `npm run build` and `npm audit`. Expected: tests, types and build pass. Report audit findings without forcing upgrades.
- [ ] **Step 4:** Run `npm start` and check in a real browser: all five views, agent create/edit/delete with reload, a full demo build, the code viewer, Open Preview, keyboard-only use, reduced motion, and no console errors.
- [ ] **Step 5:** Show the user the comparison with the legacy UI and ask for approval to delete the three legacy files. They stay recoverable from commit `6a0e0dd`.
- [ ] **Step 6:** In the "Phase 4.5: Framework Migration" section of `todo.md`, confirm Tasks 4.5.1-4.5.8 are checked and note any remaining issues. Keep all other phases and items.
- [ ] **Step 7:** Rerun the Step 3 checks after the deletion and review the full diff for secrets and unrelated changes. Check off Task 4.5.9 only after they pass.

### Task 10: Docker Compose

Run the finished app with `docker compose up`. This is for running or sharing the app; daily development stays on the npm scripts.

**Files:**
- Create: `Dockerfile`, `compose.yaml`, `.dockerignore`
- Modify: `todo.md`

**Interfaces:**
- Consumes: `npm run build`, `node server/index.ts`, `GET /api/health`, `AppConfig.clientDir` and the `SIGTERM` handling from Task 2
- Produces: one Compose service named `app` at `http://localhost:3000`

- [ ] **Step 1:** Run `docker compose version` and `docker info`. If Docker is missing or not running, stop and tell the user; do not install it.
- [ ] **Step 2:** Create `.dockerignore` with `.git`, `.env`, `.env.*`, `node_modules`, `dist`, `generated`, `docs`, `tests` and `*.log`.
- [ ] **Step 3:** Create a multi-stage `Dockerfile` on `node:24-slim`. The build stage runs `npm ci` and `npm run build`. The final stage runs `npm ci --omit=dev`, copies `server/`, `shared/` and `dist/client/`, creates `/app/generated` owned by `node`, sets `NODE_ENV=production`, switches to `USER node`, and starts with `CMD ["node", "server/index.ts"]`. Do not pass secrets as build arguments.
- [ ] **Step 4:** Create `compose.yaml`:

```yaml
services:
  app:
    build: .
    init: true
    ports:
      - "127.0.0.1:3000:3000"
    env_file:
      - path: .env
        required: false
    environment:
      HOST: 0.0.0.0
      PORT: "3000"
      GENERATED_DIR: /app/generated
    volumes:
      - ./generated:/app/generated
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
      interval: 10s
      timeout: 3s
      retries: 5
    restart: unless-stopped
```

Keep the `127.0.0.1:` port prefix. The app has no login, so exposing it to the network would let others start builds with the user's API key.

- [ ] **Step 5:** Run `docker compose config --quiet`. Expected: exit code 0. Do not run it without `--quiet`, because the full output prints values from `.env`.
- [ ] **Step 6:** Test in demo mode so no paid provider is called. In PowerShell, run `docker compose build`, then `docker compose run --rm --service-ports -e LLM_PROVIDER=demo app`. Confirm that `/api/health` reports `demo`, a build completes, and its files appear in `generated/` on the host. Stop the container, start it again, and confirm that the project is still listed.
- [ ] **Step 7:** Check that `.env` is not in the image: `docker compose run --rm --no-deps app node -e "console.log(require('node:fs').existsSync('/app/.env'))"`. Expected: `false`.
- [ ] **Step 8:** Run `docker compose up -d --wait`. Expected: the service becomes healthy. Run `docker compose down`. Expected: it stops within 10 seconds and `generated/` is kept. Do not start builds in this step, because it may use the real provider from `.env`.
- [ ] **Step 9:** Record the usage in `todo.md`: `docker compose up` to run, and `docker compose up --build` after code changes. On Linux, create `generated/` first and make it writable by UID 1000. Review the diff.

## Rollback

- Tasks 1-4: restore the affected `server/`, `tests/` and `package.json` files from `6a0e0dd`. Project files in `generated/` keep the same format.
- Tasks 5-8: the legacy UI is still served on port 3000, so stop using the Vite client.
- Task 9: restore the legacy files and the allowlist route.
- Task 10: run `docker compose down`, then use `npm start`. Files in `generated/` stay on the host.
- Get the user's approval before any restore that would discard uncommitted work.
