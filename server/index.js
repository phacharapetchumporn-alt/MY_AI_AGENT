'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { getConfig, ROOT_DIR } = require('./config');
const { BuildOrchestrator } = require('./orchestrator');
const {
    isValidProjectId,
    resolveSafePath,
    listProjects,
    readProject
} = require('./sandbox');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.md': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon'
};

const DASHBOARD_FILES = new Map([
    ['/', 'index.html'],
    ['/index.html', 'index.html'],
    ['/styles.css', 'styles.css'],
    ['/app.js', 'app.js']
]);

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store'
    });
    res.end(body);
}

function readJsonBody(req, maxBytes) {
    return new Promise((resolve, reject) => {
        let received = 0;
        const chunks = [];
        req.on('data', chunk => {
            received += chunk.length;
            if (received > maxBytes) {
                const err = new Error('Request body too large');
                err.statusCode = 413;
                reject(err);
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            if (!raw.trim()) {
                resolve({});
                return;
            }
            try {
                resolve(JSON.parse(raw));
            } catch {
                const err = new Error('Invalid JSON payload');
                err.statusCode = 400;
                reject(err);
            }
        });
        req.on('error', reject);
    });
}

function serveStaticFile(res, filePath, extraHeaders = {}) {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        sendJson(res, 404, { error: 'Not found' });
        return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        ...extraHeaders
    });
    fs.createReadStream(filePath).pipe(res);
}

function createServer(overrideConfig = null) {
    const config = overrideConfig || getConfig();
    const orchestrator = new BuildOrchestrator(config);

    const server = http.createServer(async (req, res) => {
        try {
            const rawPathname = decodeURIComponent((req.url || '/').split('?')[0]);
            if (rawPathname.startsWith('/preview/') && (rawPathname.includes('..') || rawPathname.includes('\\') || rawPathname.includes('\0'))) {
                sendJson(res, 400, { error: 'Path traversal is not allowed' });
                return;
            }
            const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
            const pathname = decodeURIComponent(url.pathname);

            // Health check
            if (req.method === 'GET' && pathname === '/api/health') {
                sendJson(res, 200, {
                    status: 'ok',
                    provider: config.activeProvider,
                    model: config.activeProvider === 'gemini'
                        ? config.geminiModel
                        : config.activeProvider === 'openai'
                            ? config.openaiModel
                            : 'local-demo-template',
                    generatedDir: path.basename(config.generatedDir)
                });
                return;
            }

            // Server-Sent Events stream
            if (req.method === 'GET' && pathname === '/api/events') {
                res.writeHead(200, {
                    'Content-Type': 'text/event-stream; charset=utf-8',
                    'Cache-Control': 'no-cache, no-transform',
                    'Connection': 'keep-alive',
                    'X-Accel-Buffering': 'no'
                });
                res.write(`event: connected\ndata: ${JSON.stringify({ provider: config.activeProvider })}\n\n`);
                orchestrator.addClient(res);
                return;
            }

            // List generated projects
            if (req.method === 'GET' && pathname === '/api/projects') {
                sendJson(res, 200, { projects: listProjects(config.generatedDir) });
                return;
            }

            // Read project metadata & files
            const projectFilesMatch = pathname.match(/^\/api\/projects\/([^/]+)\/files$/);
            if (req.method === 'GET' && projectFilesMatch) {
                const projectId = projectFilesMatch[1];
                if (!isValidProjectId(projectId)) {
                    sendJson(res, 400, { error: 'Invalid project ID' });
                    return;
                }
                const project = readProject(config.generatedDir, projectId);
                if (!project) {
                    sendJson(res, 404, { error: 'Project not found' });
                    return;
                }
                sendJson(res, 200, project);
                return;
            }

            // Get job status
            const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+)$/);
            if (req.method === 'GET' && jobMatch) {
                const job = orchestrator.getJob(jobMatch[1]);
                if (!job) {
                    sendJson(res, 404, { error: 'Job not found' });
                    return;
                }
                sendJson(res, 200, { job });
                return;
            }

            // Trigger build job
            if (req.method === 'POST' && pathname === '/api/build') {
                const body = await readJsonBody(req, config.maxRequestBytes);
                const job = orchestrator.startBuild({
                    prompt: body.prompt,
                    projectName: body.projectName
                });
                sendJson(res, 202, { job });
                return;
            }

            // Sandboxed generated website preview
            const previewMatch = pathname.match(/^\/preview\/([^/]+)(\/.*)?$/);
            if (req.method === 'GET' && previewMatch) {
                const projectId = previewMatch[1];
                if (!isValidProjectId(projectId)) {
                    sendJson(res, 400, { error: 'Invalid project ID' });
                    return;
                }
                const subPathRaw = previewMatch[2] || '/';
                // Redirect bare /preview/<id> to /preview/<id>/ so relative assets resolve properly
                if (!previewMatch[2]) {
                    res.writeHead(302, { Location: `/preview/${projectId}/` });
                    res.end();
                    return;
                }
                const relPath = subPathRaw === '/' ? 'index.html' : subPathRaw.replace(/^\/+/, '');
                const projectDir = resolveSafePath(config.generatedDir, projectId).targetResolved;
                const { targetResolved } = resolveSafePath(projectDir, relPath);
                serveStaticFile(res, targetResolved, {
                    'Cache-Control': 'no-store',
                    'Content-Security-Policy': "default-src 'self' 'unsafe-inline' data: https:; frame-ancestors 'self';"
                });
                return;
            }

            // Dashboard static files (strict allowlist)
            if (req.method === 'GET' && DASHBOARD_FILES.has(pathname)) {
                const filename = DASHBOARD_FILES.get(pathname);
                serveStaticFile(res, path.join(ROOT_DIR, filename), {
                    'Cache-Control': 'no-cache'
                });
                return;
            }

            sendJson(res, 404, { error: 'Route not found' });
        } catch (err) {
            const status = err.statusCode || 400;
            sendJson(res, status, { error: err.message || 'Internal server error' });
        }
    });

    return { server, config, orchestrator };
}

if (require.main === module) {
    const { server, config } = createServer();
    server.listen(config.port, config.host, () => {
        console.log(`AI Command Center server running at http://${config.host}:${config.port}`);
        console.log(`LLM Provider: ${config.activeProvider}`);
        console.log(`Sandbox Dir:  ${config.generatedDir}`);
    });
}

module.exports = { createServer };
