# Project Task Roadmap: AI Command Center & Autonomous Web Builder

## Overview
- **Objective**: Stabilize the existing Dashboard (Phase 1), build a real zero-dependency Node.js Web-Builder Backend MVP (Phase 4) with live `<iframe>` preview and SSE status streaming, and keep the 8-agent AI Employee Team architecture ready for Phase 5 multi-agent expansion.
- **Target Files**:
  - `index.html`, `styles.css`, `app.js` — Bug fixes, XSS protection, Web Builder view, live SSE integration
  - `package.json`, `.env.example`, `.gitignore` — Runtime scripts and configuration template
  - `server/config.js`, `server/sandbox.js`, `server/llm.js`, `server/orchestrator.js`, `server/index.js` — Backend MVP
  - `tests/server.test.js` — Automated unit & integration tests

## Phase 1: Core Stabilization & Bug Fixes
- [x] Task 1.1: Add `escapeHtml()` XSS protection across all dynamic `innerHTML` renders and remove inline toast `onclick`
- [x] Task 1.2: Fix duplicate checkbox toggle bug in `_populateConnectionCheckboxes()` and add `Escape` key modal closing
- [x] Task 1.3: Fix Three.js 3D node drift (`baseY`), add WebGL `dispose()` cleanup, use `delta` time, distinguish drag vs click, and fix particle toggle sync
- [x] Task 1.4: Fix `_restartAgent()` race condition, sync `_onStoreChange()`, remove dead code (`_generateMockFlows`, duplicate connection)
- [x] Task 1.5: Add `localStorage` persistence, `maintenance` filter tag, Grid search/filter sync, and CDN fallback when `THREE` is unavailable

## Phase 4: Web-Builder Backend MVP (Vertical Slice)
- [x] Task 4.1: Add `package.json`, `.env.example`, `.gitignore`, and `server/config.js` (zero-dependency `.env` loader)
- [x] Task 4.2: Implement `server/sandbox.js` with strict path-traversal protection and file validation inside `generated/<projectId>/`
- [x] Task 4.3: Implement `server/llm.js` supporting Gemini API, OpenAI-compatible API, and built-in Demo Mode template generator
- [x] Task 4.4: Implement `server/orchestrator.js` pipeline (`Captain → Nova → Atlas → Sherlock`) with static QA checks and SSE event emission
- [x] Task 4.5: Implement `server/index.js` HTTP server serving Dashboard, sandboxed `/preview/<id>/`, REST API, and `/api/events` SSE stream
- [x] Task 4.6: Integrate `Builder` view (prompt input, pipeline progress, sandboxed live `<iframe>` preview, code viewer, recent projects) into Dashboard and connect SSE events

## Phase 4 Verification
- [x] Task V.1: Pass `node --check` on all JS files and `node --test` for sandbox, QA, LLM parser, and API end-to-end tests
- [x] Task V.2: Verify server starts cleanly, builds a demo web project via `POST /api/build`, serves preview HTML/CSS/JS, and streams SSE events

## Phase 4.5: Framework Migration (Next — before Phase 5)
Plan: [React + Fastify + TypeScript](docs/superpowers/plans/2026-12-24-react-fastify-typescript-migration.md)

- [ ] Task 4.5.1: Convert the backend to TypeScript and ESM
- [ ] Task 4.5.2: Move the HTTP server to Fastify
- [ ] Task 4.5.3: Add request guards and preview isolation
- [ ] Task 4.5.4: Update the Gemini default; add LLM timeout and build limit
- [ ] Task 4.5.5: Set up the Vite + React shell and agent store
- [ ] Task 4.5.6: Port agent management
- [ ] Task 4.5.7: Port Builder, live events, logs, flows and metrics
- [ ] Task 4.5.8: Port the 3D network
- [ ] Task 4.5.9: Cut over to the new client and remove legacy files after approval
- [ ] Task 4.5.10: Add Docker Compose so `docker compose up` runs the app

## Phase 5: Multi-Agent AI Employee Team (Next — Planned)
- [ ] Task 5.1: Replace generic mock agents with 8 named AI employees (Captain, Milo, Athena, Pixel, Nova, Atlas, Sherlock, Fixer) with real prompts, schemas, and tool permissions
- [ ] Task 5.2: Add Employee Directory Cards with unique SVG icons, accent borders, responsibilities, and deliverables
- [ ] Task 5.3: Expand Detail Panel and 3D Network with directional workflow connections (`Captain→Milo→Athena/Pixel→Nova/Atlas→Sherlock↔Fixer→Captain`)
- [ ] Task 5.4: Add real Playwright/headless browser QA and automated `Sherlock ↔ Fixer` self-fix loop (with `maxRetries`)
- [ ] Task 5.5: Add mobile drawer navigation and `.zip` project export
