'use strict';

const crypto = require('node:crypto');
const { generateWebsite } = require('./llm');
const {
    createProjectId,
    validateFiles,
    writeProjectFiles,
    runStaticQA
} = require('./sandbox');

class BuildOrchestrator {
    constructor(config) {
        this.config = config;
        this.jobs = new Map();
        this.sseClients = new Set();
        this.maxJobs = 50;
    }

    addClient(res) {
        this.sseClients.add(res);
        res.on('close', () => {
            this.sseClients.delete(res);
        });
    }

    broadcast(event, data) {
        const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        for (const client of this.sseClients) {
            try {
                client.write(payload);
            } catch {
                this.sseClients.delete(client);
            }
        }
    }

    _log(level, source, message, jobId = null) {
        const now = new Date();
        const entry = {
            time: now.toTimeString().split(' ')[0],
            level,
            source,
            message,
            jobId,
            timestamp: now.toISOString()
        };
        this.broadcast('log', entry);
        return entry;
    }

    _setAgentStatus(agentRole, status, detail = '') {
        this.broadcast('agent-status', { agentRole, status, detail, timestamp: new Date().toISOString() });
    }

    _updateJob(job, patch) {
        Object.assign(job, patch, { updatedAt: new Date().toISOString() });
        this.broadcast('job-update', this.serializeJob(job));
    }

    serializeJob(job) {
        return {
            id: job.id,
            projectId: job.projectId,
            projectName: job.projectName,
            prompt: job.prompt,
            provider: job.provider,
            model: job.model,
            status: job.status,
            stage: job.stage,
            stages: job.stages,
            summary: job.summary,
            previewUrl: job.previewUrl,
            qa: job.qa,
            fileCount: job.fileCount,
            error: job.error,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt
        };
    }

    getJob(id) {
        const job = this.jobs.get(id);
        return job ? this.serializeJob(job) : null;
    }

    _pruneOldJobs() {
        if (this.jobs.size <= this.maxJobs) return;
        const oldestKey = this.jobs.keys().next().value;
        if (oldestKey) this.jobs.delete(oldestKey);
    }

    startBuild({ prompt, projectName }) {
        const trimmedPrompt = String(prompt || '').trim();
        if (!trimmedPrompt) {
            const err = new Error('Prompt is required');
            err.statusCode = 400;
            throw err;
        }
        if (trimmedPrompt.length > this.config.maxPromptLength) {
            const err = new Error(`Prompt exceeds maximum length (${this.config.maxPromptLength} chars)`);
            err.statusCode = 400;
            throw err;
        }

        const id = crypto.randomUUID();
        const derivedName = String(projectName || '').trim() || trimmedPrompt.slice(0, 42);
        const projectId = createProjectId(derivedName);
        const now = new Date().toISOString();

        const job = {
            id,
            projectId,
            projectName: derivedName,
            prompt: trimmedPrompt,
            provider: this.config.activeProvider,
            model: null,
            status: 'queued',
            stage: 'captain',
            stages: {
                captain: 'pending',
                nova: 'pending',
                atlas: 'pending',
                sherlock: 'pending'
            },
            summary: '',
            previewUrl: null,
            qa: null,
            fileCount: 0,
            error: null,
            createdAt: now,
            updatedAt: now
        };

        this.jobs.set(id, job);
        this._pruneOldJobs();
        this.broadcast('job-update', this.serializeJob(job));

        // Run asynchronously so POST /api/build responds immediately
        setImmediate(() => {
            this._executePipeline(job).catch(() => {
                // Error already handled inside _executePipeline
            });
        });

        return this.serializeJob(job);
    }

    async _executePipeline(job) {
        try {
            // Stage 1: Captain (Planning)
            job.stages.captain = 'working';
            this._updateJob(job, { status: 'running', stage: 'captain' });
            this._setAgentStatus('orchestrator', 'active', `Planning "${job.projectName}"`);
            this._log('info', 'Captain', `Accepted build job for "${job.projectName}" (${this.config.activeProvider} mode)`, job.id);

            job.stages.captain = 'completed';
            this._updateJob(job, { stage: 'nova' });

            // Stage 2: Nova (Code Generation)
            job.stages.nova = 'working';
            this._updateJob(job, { stage: 'nova' });
            this._setAgentStatus('generator', 'active', 'Generating HTML/CSS/JS');
            this._log('info', 'Nova', `Generating website files via ${this.config.activeProvider}...`, job.id);

            const generated = await generateWebsite({
                prompt: job.prompt,
                projectName: job.projectName,
                config: this.config
            });

            job.provider = generated.provider;
            job.model = generated.model;
            job.stages.nova = 'completed';
            this._log('success', 'Nova', `Generated ${generated.files.length} file(s) using ${generated.model}`, job.id);

            // Stage 3: Atlas (Sandbox Validation & Write)
            job.stages.atlas = 'working';
            this._updateJob(job, { stage: 'atlas' });
            this._setAgentStatus('processor', 'active', 'Writing files into sandbox');

            const validatedFiles = validateFiles(generated.files, this.config);
            const meta = {
                id: job.projectId,
                name: generated.title || job.projectName,
                prompt: job.prompt,
                summary: generated.summary || '',
                provider: generated.provider,
                model: generated.model,
                fileCount: validatedFiles.length,
                files: validatedFiles.map(f => ({ path: f.path, bytes: f.bytes })),
                previewUrl: `/preview/${job.projectId}/`,
                createdAt: job.createdAt
            };

            writeProjectFiles(this.config.generatedDir, job.projectId, validatedFiles, meta);
            job.stages.atlas = 'completed';
            job.fileCount = validatedFiles.length;
            job.previewUrl = meta.previewUrl;
            job.summary = meta.summary;
            this._log('success', 'Atlas', `Saved ${validatedFiles.length} validated file(s) to generated/${job.projectId}/`, job.id);

            // Stage 4: Sherlock (Static QA)
            job.stages.sherlock = 'working';
            this._updateJob(job, { stage: 'sherlock' });
            this._setAgentStatus('guardian', 'active', 'Running static QA checks');

            const qa = runStaticQA(validatedFiles);
            job.qa = qa;
            if (qa.passed) {
                job.stages.sherlock = qa.issues.length > 0 ? 'warning' : 'completed';
                this._log(
                    qa.issues.length > 0 ? 'warn' : 'success',
                    'Sherlock',
                    `QA passed (${qa.checks.length} checks, ${qa.issues.length} warning(s))`,
                    job.id
                );
            } else {
                job.stages.sherlock = 'failed';
                this._log(
                    'error',
                    'Sherlock',
                    `QA found ${qa.issues.length} issue(s): ${qa.issues.map(i => i.message).join('; ')}`,
                    job.id
                );
            }

            const finalStatus = qa.passed ? 'completed' : 'completed_with_issues';
            this._updateJob(job, { status: finalStatus, stage: 'done' });
            this._setAgentStatus('orchestrator', 'active', `Build ready: ${job.projectName}`);
            this._log('success', 'System', `Project ready at ${job.previewUrl}`, job.id);
        } catch (err) {
            if (job.stages[job.stage] === 'working') {
                job.stages[job.stage] = 'failed';
            }
            this._setAgentStatus('guardian', 'error', err.message);
            this._updateJob(job, { status: 'failed', error: err.message });
            this._log('error', 'System', `Build failed: ${err.message}`, job.id);
        }
    }
}

module.exports = {
    BuildOrchestrator
};
