'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ALLOWED_EXTENSIONS = new Set(['.html', '.css', '.js', '.json', '.svg', '.md', '.txt']);
const PROJECT_ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
const META_FILENAME = '_meta.json';

function slugify(input) {
    return String(input || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32);
}

function createProjectId(name) {
    const base = slugify(name) || 'web-app';
    const suffix = crypto.randomBytes(3).toString('hex');
    return `${base}-${suffix}`;
}

function isValidProjectId(projectId) {
    return typeof projectId === 'string' && PROJECT_ID_RE.test(projectId);
}

function resolveSafePath(rootDir, relativePath) {
    if (typeof relativePath !== 'string' || !relativePath.trim()) {
        throw new Error('File path must be a non-empty string');
    }
    if (relativePath.includes('\0')) {
        throw new Error('File path contains null byte');
    }
    // Reject absolute Windows/POSIX paths and normalize separators
    const cleaned = relativePath.trim().replace(/\\/g, '/');
    if (cleaned.startsWith('/') || /^[a-zA-Z]:/.test(cleaned)) {
        throw new Error(`Absolute paths are not allowed: ${relativePath}`);
    }
    const normalized = path.posix.normalize(cleaned);
    if (normalized === '.' || normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
        throw new Error(`Path traversal detected: ${relativePath}`);
    }

    const baseResolved = path.resolve(rootDir);
    const targetResolved = path.resolve(baseResolved, normalized);
    if (targetResolved !== baseResolved && !targetResolved.startsWith(baseResolved + path.sep)) {
        throw new Error(`Resolved path escapes sandbox: ${relativePath}`);
    }
    return { normalized, targetResolved };
}

function validateFiles(files, limits = {}) {
    const maxFiles = limits.maxFilesPerProject || 12;
    const maxBytes = limits.maxFileBytes || 250000;

    if (!Array.isArray(files) || files.length === 0) {
        throw new Error('Generated output must contain at least one file');
    }
    if (files.length > maxFiles) {
        throw new Error(`Too many files generated (${files.length} > max ${maxFiles})`);
    }

    const seen = new Set();
    const validated = [];

    for (const file of files) {
        if (!file || typeof file.path !== 'string' || typeof file.content !== 'string') {
            throw new Error('Each file entry must have string "path" and "content"');
        }
        const { normalized } = resolveSafePath('/sandbox-check', file.path);
        const ext = path.posix.extname(normalized).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) {
            throw new Error(`Disallowed file extension "${ext}" in "${normalized}"`);
        }
        if (normalized === META_FILENAME) {
            throw new Error(`Reserved filename "${META_FILENAME}" cannot be overwritten`);
        }
        if (seen.has(normalized)) {
            throw new Error(`Duplicate file path "${normalized}"`);
        }
        const byteLength = Buffer.byteLength(file.content, 'utf8');
        if (byteLength > maxBytes) {
            throw new Error(`File "${normalized}" exceeds size limit (${byteLength} > ${maxBytes} bytes)`);
        }

        seen.add(normalized);
        validated.push({ path: normalized, content: file.content, bytes: byteLength });
    }

    if (!seen.has('index.html')) {
        throw new Error('Generated website must include "index.html"');
    }

    return validated;
}

function writeProjectFiles(generatedDir, projectId, files, meta) {
    if (!isValidProjectId(projectId)) {
        throw new Error(`Invalid project ID: ${projectId}`);
    }
    const projectDir = resolveSafePath(generatedDir, projectId).targetResolved;
    fs.mkdirSync(projectDir, { recursive: true });

    for (const file of files) {
        const { targetResolved } = resolveSafePath(projectDir, file.path);
        fs.mkdirSync(path.dirname(targetResolved), { recursive: true });
        fs.writeFileSync(targetResolved, file.content, 'utf8');
    }

    const metaPath = path.join(projectDir, META_FILENAME);
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
    return projectDir;
}

function listProjects(generatedDir) {
    if (!fs.existsSync(generatedDir)) return [];
    const entries = fs.readdirSync(generatedDir, { withFileTypes: true });
    const projects = [];

    for (const entry of entries) {
        if (!entry.isDirectory() || !isValidProjectId(entry.name)) continue;
        const metaPath = path.join(generatedDir, entry.name, META_FILENAME);
        if (!fs.existsSync(metaPath)) continue;
        try {
            const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
            projects.push(meta);
        } catch {
            // Skip malformed project metadata
        }
    }

    return projects.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function collectFilesRecursive(rootDir, currentDir, output) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
            collectFilesRecursive(rootDir, fullPath, output);
        } else if (entry.isFile() && entry.name !== META_FILENAME) {
            const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
            const content = fs.readFileSync(fullPath, 'utf8');
            output.push({
                path: relPath,
                content,
                bytes: Buffer.byteLength(content, 'utf8')
            });
        }
    }
}

function readProject(generatedDir, projectId) {
    if (!isValidProjectId(projectId)) {
        return null;
    }
    const projectDir = resolveSafePath(generatedDir, projectId).targetResolved;
    const metaPath = path.join(projectDir, META_FILENAME);
    if (!fs.existsSync(projectDir) || !fs.existsSync(metaPath)) {
        return null;
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    const files = [];
    collectFilesRecursive(projectDir, projectDir, files);
    files.sort((a, b) => a.path.localeCompare(b.path));
    return { meta, files };
}

function runStaticQA(files) {
    const issues = [];
    const checks = [];
    const fileSet = new Set(files.map(f => f.path));
    const indexFile = files.find(f => f.path === 'index.html');

    if (!indexFile) {
        issues.push({ severity: 'error', file: 'index.html', message: 'Missing index.html entry file' });
        return { passed: false, checks, issues };
    }

    const html = indexFile.content;
    if (!/<!doctype\s+html>/i.test(html)) {
        issues.push({ severity: 'warn', file: 'index.html', message: 'Missing <!DOCTYPE html> declaration' });
    } else {
        checks.push('HTML5 doctype present');
    }

    if (!/<title>[\s\S]*?<\/title>/i.test(html)) {
        issues.push({ severity: 'warn', file: 'index.html', message: 'Missing <title> tag' });
    } else {
        checks.push('Document <title> present');
    }

    if (!/<meta[^>]+name=["']viewport["']/i.test(html)) {
        issues.push({ severity: 'warn', file: 'index.html', message: 'Missing responsive viewport meta tag' });
    } else {
        checks.push('Responsive viewport meta present');
    }

    // Check relative href/src references exist
    const refRegex = /(?:href|src)=["']([^"']+)["']/gi;
    let match;
    while ((match = refRegex.exec(html)) !== null) {
        const ref = match[1].trim();
        if (
            !ref ||
            ref.startsWith('#') ||
            ref.startsWith('http://') ||
            ref.startsWith('https://') ||
            ref.startsWith('data:') ||
            ref.startsWith('mailto:') ||
            ref.startsWith('tel:')
        ) {
            continue;
        }
        const cleanRef = ref.split('?')[0].split('#')[0].replace(/^\.\//, '');
        if (cleanRef && !fileSet.has(cleanRef)) {
            issues.push({ severity: 'error', file: 'index.html', message: `Broken local reference: "${ref}"` });
        }
    }
    if (!issues.some(i => i.message.startsWith('Broken local reference'))) {
        checks.push('All local HTML references resolve');
    }

    // Validate JS syntax without executing code
    for (const file of files) {
        if (path.posix.extname(file.path).toLowerCase() === '.js') {
            try {
                new vm.Script(file.content, { filename: file.path });
                checks.push(`Valid JS syntax: ${file.path}`);
            } catch (err) {
                issues.push({ severity: 'error', file: file.path, message: `JS syntax error: ${err.message}` });
            }
        }
    }

    const hasError = issues.some(i => i.severity === 'error');
    return {
        passed: !hasError,
        checks,
        issues
    };
}

module.exports = {
    ALLOWED_EXTENSIONS,
    createProjectId,
    isValidProjectId,
    resolveSafePath,
    validateFiles,
    writeProjectFiles,
    listProjects,
    readProject,
    runStaticQA,
    slugify
};
