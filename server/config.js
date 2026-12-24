'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(envPath) {
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        let value = trimmed.slice(eqIdx + 1).trim();
        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1);
        }
        if (process.env[key] === undefined) {
            process.env[key] = value;
        }
    }
}

loadEnvFile(path.join(ROOT_DIR, '.env'));

function parsePositiveInt(value, fallback) {
    const n = Number.parseInt(value, 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}

function getConfig() {
    const requestedProvider = (process.env.LLM_PROVIDER || 'auto').toLowerCase();
    const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
    const openaiApiKey = (process.env.OPENAI_API_KEY || '').trim();

    let activeProvider = 'demo';
    if (requestedProvider === 'gemini' && geminiApiKey) {
        activeProvider = 'gemini';
    } else if (requestedProvider === 'openai' && openaiApiKey) {
        activeProvider = 'openai';
    } else if (requestedProvider === 'demo') {
        activeProvider = 'demo';
    } else if (requestedProvider === 'auto') {
        if (geminiApiKey) activeProvider = 'gemini';
        else if (openaiApiKey) activeProvider = 'openai';
    }

    return {
        rootDir: ROOT_DIR,
        generatedDir: path.resolve(process.env.GENERATED_DIR || path.join(ROOT_DIR, 'generated')),
        host: process.env.HOST || '127.0.0.1',
        port: parsePositiveInt(process.env.PORT, 3000),
        requestedProvider,
        activeProvider,
        geminiApiKey,
        geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        openaiApiKey,
        openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
        openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        maxFilesPerProject: parsePositiveInt(process.env.MAX_FILES_PER_PROJECT, 12),
        maxFileBytes: parsePositiveInt(process.env.MAX_FILE_BYTES, 250000),
        maxPromptLength: 4000,
        maxRequestBytes: 100 * 1024
    };
}

module.exports = {
    ROOT_DIR,
    getConfig,
    loadEnvFile
};
