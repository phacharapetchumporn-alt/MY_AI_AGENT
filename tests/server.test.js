'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const { resolveSafePath, validateFiles, runStaticQA } = require('../server/sandbox');
const { extractJsonObject, generateDemoSite } = require('../server/llm');
const { createServer } = require('../server/index');

test('resolveSafePath blocks traversal, absolute paths, and null bytes', () => {
    assert.throws(() => resolveSafePath('/tmp/box', '../secret.txt'));
    assert.throws(() => resolveSafePath('/tmp/box', 'sub/../../secret.txt'));
    assert.throws(() => resolveSafePath('/tmp/box', '/etc/passwd'));
    assert.throws(() => resolveSafePath('/tmp/box', 'C:\\Windows\\System32\\cmd.exe'));
    assert.throws(() => resolveSafePath('/tmp/box', 'ok.html\0.exe'));
    const safe = resolveSafePath('/tmp/box', './assets/styles.css');
    assert.equal(safe.normalized, 'assets/styles.css');
});

test('validateFiles enforces allowed extensions, index.html, and reserved meta name', () => {
    assert.throws(() => validateFiles([{ path: 'styles.css', content: 'body{}' }]));
    assert.throws(() => validateFiles([
        { path: 'index.html', content: '<!doctype html>' },
        { path: 'evil.exe', content: 'binary' }
    ]));
    assert.throws(() => validateFiles([
        { path: 'index.html', content: '<!doctype html>' },
        { path: '_meta.json', content: '{}' }
    ]));
    assert.throws(() => validateFiles([
        { path: 'index.html', content: '<!doctype html>' },
        { path: 'index.html', content: 'duplicate' }
    ]));

    const valid = validateFiles([
        { path: 'index.html', content: '<!doctype html><title>Hi</title>' },
        { path: 'app.js', content: 'console.log(1);' }
    ]);
    assert.equal(valid.length, 2);
});

test('extractJsonObject parses raw, fenced, and wrapped JSON', () => {
    assert.deepEqual(extractJsonObject('{"a":1}'), { a: 1 });
    assert.deepEqual(extractJsonObject('```json\n{"b":2}\n```'), { b: 2 });
    assert.deepEqual(extractJsonObject('Here is output: {"c":3} done.'), { c: 3 });
    assert.throws(() => extractJsonObject('no json here'));
});

test('runStaticQA validates HTML structure, local refs, and JS syntax', () => {
    const good = runStaticQA([
        { path: 'index.html', content: '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width"><title>T</title><link rel="stylesheet" href="styles.css"></head><body><script src="app.js"></script></body></html>' },
        { path: 'styles.css', content: 'body { color: #fff; }' },
        { path: 'app.js', content: 'const x = 1 + 2;' }
    ]);
    assert.equal(good.passed, true);
    assert.equal(good.issues.length, 0);

    const bad = runStaticQA([
        { path: 'index.html', content: '<link rel="stylesheet" href="missing.css">' },
        { path: 'app.js', content: 'const x = {' }
    ]);
    assert.equal(bad.passed, false);
    assert.ok(bad.issues.some(i => i.message.includes('missing.css')));
    assert.ok(bad.issues.some(i => i.message.includes('JS syntax error')));
});

test('generateDemoSite escapes XSS payload from user prompt', () => {
    const site = generateDemoSite('<script>alert(1)</script>', '<b>Test</b>');
    const html = site.files.find(f => f.path === 'index.html').content;
    assert.ok(!html.includes('<script>alert(1)</script>'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!html.includes('<b>Test</b>'));
});

test('HTTP API end-to-end build, preview, file inspection, and validation', async () => {
    const tempGeneratedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-builder-test-'));
    const { server } = createServer({
        rootDir: path.resolve(__dirname, '..'),
        generatedDir: tempGeneratedDir,
        host: '127.0.0.1',
        port: 0,
        activeProvider: 'demo',
        requestedProvider: 'demo',
        geminiApiKey: '',
        geminiModel: 'gemini-2.5-flash',
        openaiApiKey: '',
        openaiBaseUrl: 'https://api.openai.com/v1',
        openaiModel: 'gpt-4o-mini',
        maxFilesPerProject: 12,
        maxFileBytes: 250000,
        maxPromptLength: 4000,
        maxRequestBytes: 100 * 1024
    });

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
        // Health check
        const healthRes = await fetch(`${baseUrl}/api/health`);
        assert.equal(healthRes.status, 200);
        const health = await healthRes.json();
        assert.equal(health.provider, 'demo');

        // Dashboard serves HTML
        const dashRes = await fetch(`${baseUrl}/`);
        assert.equal(dashRes.status, 200);
        assert.match(await dashRes.text(), /Autonomous Web Builder/);

        // Reject empty prompt
        const badRes = await fetch(`${baseUrl}/api/build`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: '   ' })
        });
        assert.equal(badRes.status, 400);

        // Start demo build
        const buildRes = await fetch(`${baseUrl}/api/build`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: 'Build a coffee shop landing page', projectName: 'Cafe Demo' })
        });
        assert.equal(buildRes.status, 202);
        const { job: initialJob } = await buildRes.json();

        // Wait for async pipeline to finish
        let job = initialJob;
        for (let i = 0; i < 40 && (job.status === 'queued' || job.status === 'running'); i++) {
            await new Promise(r => setTimeout(r, 50));
            const pollRes = await fetch(`${baseUrl}/api/jobs/${initialJob.id}`);
            job = (await pollRes.json()).job;
        }

        assert.equal(job.status, 'completed');
        assert.equal(job.qa.passed, true);
        assert.equal(job.fileCount, 3);
        assert.ok(job.previewUrl.startsWith('/preview/'));

        // List projects
        const listRes = await fetch(`${baseUrl}/api/projects`);
        const { projects } = await listRes.json();
        assert.equal(projects.length, 1);
        assert.equal(projects[0].id, job.projectId);

        // Inspect project files
        const filesRes = await fetch(`${baseUrl}/api/projects/${job.projectId}/files`);
        assert.equal(filesRes.status, 200);
        const projectData = await filesRes.json();
        assert.deepEqual(projectData.files.map(f => f.path), ['app.js', 'index.html', 'styles.css']);

        // Preview HTML & headers
        const previewRes = await fetch(`${baseUrl}${job.previewUrl}`);
        assert.equal(previewRes.status, 200);
        assert.equal(previewRes.headers.get('x-content-type-options'), 'nosniff');
        assert.match(previewRes.headers.get('content-security-policy') || '', /frame-ancestors 'self'/);
        assert.match(await previewRes.text(), /Cafe Demo/);

        // Verify SSE endpoint responds with event-stream and connected event
        const sseStatus = await new Promise((resolve, reject) => {
            const req = http.get(`${baseUrl}/api/events`, (res) => {
                res.once('data', chunk => {
                    const text = chunk.toString('utf8');
                    req.destroy();
                    resolve({
                        status: res.statusCode,
                        contentType: res.headers['content-type'],
                        body: text
                    });
                });
            });
            req.on('error', reject);
        });
        assert.equal(sseStatus.status, 200);
        assert.match(sseStatus.contentType || '', /text\/event-stream/);
        assert.match(sseStatus.body, /event: connected/);

        // Block raw encoded traversal attempt in preview route (use http.get so URL isn't pre-normalized)
        const travStatus = await new Promise((resolve, reject) => {
            const req = http.request({
                host: '127.0.0.1',
                port,
                path: `/preview/${job.projectId}/%2e%2e/%2e%2e/package.json`,
                method: 'GET'
            }, (res) => {
                res.resume();
                res.on('end', () => resolve(res.statusCode));
            });
            req.on('error', reject);
            req.end();
        });
        assert.equal(travStatus, 400);
    } finally {
        await new Promise(resolve => server.close(resolve));
        fs.rmSync(tempGeneratedDir, { recursive: true, force: true });
    }
});
