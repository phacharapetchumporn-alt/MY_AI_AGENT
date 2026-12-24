'use strict';

const SYSTEM_PROMPT = `You are Nova, an expert senior web developer inside an AI Agent Command Center.
Build a complete, polished, responsive static website based on the user's prompt.
Requirements:
- Return ONLY a valid JSON object (no markdown fences, no commentary).
- Schema:
{
  "title": "Short project title",
  "summary": "One concise sentence describing what was built",
  "files": [
    { "path": "index.html", "content": "..." },
    { "path": "styles.css", "content": "..." },
    { "path": "app.js", "content": "..." }
  ]
}
- Always include "index.html" referencing local relative assets ("styles.css", "app.js").
- Use modern clean HTML5, CSS3 (responsive layout, pleasing typography, cohesive color palette), and vanilla JavaScript with real interactivity matching the prompt.
- Include <!DOCTYPE html>, <meta charset="UTF-8">, <meta name="viewport" content="width=device-width, initial-scale=1.0">, and a descriptive <title>.
- Do NOT rely on broken local images; use clean CSS styling or inline SVG where graphics are needed.
- Escape any dynamic user input with textContent rather than unsafe innerHTML.
- Keep everything self-contained with relative file paths only.`;

function extractJsonObject(text) {
    if (typeof text !== 'string' || !text.trim()) {
        throw new Error('LLM returned empty output');
    }
    const trimmed = text.trim();

    // 1. Direct JSON
    try {
        return JSON.parse(trimmed);
    } catch {
        // Continue to fallback extraction
    }

    // 2. Markdown fenced JSON block
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
        try {
            return JSON.parse(fenceMatch[1].trim());
        } catch {
            // Continue
        }
    }

    // 3. First outermost {...} slice
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
        return JSON.parse(trimmed.slice(start, end + 1));
    }

    throw new Error('Could not parse JSON object from LLM response');
}

async function generateWithGemini(prompt, config) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent`;
    const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': config.geminiApiKey
        },
        body: JSON.stringify({
            systemInstruction: {
                parts: [{ text: SYSTEM_PROMPT }]
            },
            contents: [
                { role: 'user', parts: [{ text: prompt }] }
            ],
            generationConfig: {
                temperature: 0.6,
                responseMimeType: 'application/json'
            }
        })
    });

    if (!response.ok) {
        const body = await response.text();
        throw new Error(`Gemini API error (${response.status}): ${body.slice(0, 300)}`);
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return extractJsonObject(rawText);
}

async function generateWithOpenAI(prompt, config) {
    const endpoint = `${config.openaiBaseUrl}/chat/completions`;
    const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${config.openaiApiKey}`
        },
        body: JSON.stringify({
            model: config.openaiModel,
            temperature: 0.6,
            response_format: { type: 'json_object' },
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: prompt }
            ]
        })
    });

    if (!response.ok) {
        const body = await response.text();
        throw new Error(`OpenAI API error (${response.status}): ${body.slice(0, 300)}`);
    }

    const data = await response.json();
    const rawText = data?.choices?.[0]?.message?.content || '';
    return extractJsonObject(rawText);
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function generateDemoSite(prompt, projectName) {
    const cleanTitle = (projectName || prompt.slice(0, 40) || 'AI Web App').trim();
    const safeTitle = escapeHtml(cleanTitle);
    const safePrompt = escapeHtml(prompt.trim());

    const lower = prompt.toLowerCase();
    let accent = '#06b6d4';
    let accent2 = '#7c3aed';
    let badge = 'DEMO BUILD';
    let cards = [
        { title: 'Interactive Layout', desc: 'Responsive CSS Grid section scaffolded directly from your prompt.' },
        { title: 'Live Controls', desc: 'Working JavaScript theme switcher, quick filter, and action feedback.' },
        { title: 'Sandbox Verified', desc: 'Written inside an isolated project folder and validated by Sherlock QA.' }
    ];

    if (/coffee|cafe|bakery|food|restaurant|กาแฟ|ร้านอาหาร/.test(lower)) {
        accent = '#d97706';
        accent2 = '#b45309';
        badge = 'DEMO · FOOD & CAFE';
        cards = [
            { title: 'Signature Menu', desc: 'Seasonal roasts, artisan pastries, and chef specials arranged cleanly.' },
            { title: 'Quick Table Booking', desc: 'Interactive booking drawer demo ready to connect to your backend.' },
            { title: 'Opening Hours', desc: 'Daily 08:00 – 20:00 with location and contact summary.' }
        ];
    } else if (/portfolio|resume|cv|ผลงาน|โปรไฟล์/.test(lower)) {
        accent = '#10b981';
        accent2 = '#0284c7';
        badge = 'DEMO · PORTFOLIO';
        cards = [
            { title: 'Featured Projects', desc: 'Showcase grid for shipped case studies, demos, and source links.' },
            { title: 'Core Skills', desc: 'Structured overview of engineering, product, and design strengths.' },
            { title: 'Contact CTA', desc: 'Direct inquiry action ready to wire to email or form endpoints.' }
        ];
    } else if (/todo|task|kanban|dashboard|งาน|แดชบอร์ด/.test(lower)) {
        accent = '#3b82f6';
        accent2 = '#8b5cf6';
        badge = 'DEMO · WORKSPACE';
        cards = [
            { title: 'Task Queue', desc: 'Track priorities, status badges, and completion progress clearly.' },
            { title: 'Quick Metrics', desc: 'Live KPI cards prepared to bind with real API data streams.' },
            { title: 'Focus Mode', desc: 'Switch themes and filter visible workspace items instantaneously.' }
        ];
    }

    const cardsHtml = cards.map((card, idx) => `
            <article class="feature-card" data-index="${idx}">
                <div class="card-index">0${idx + 1}</div>
                <h3>${escapeHtml(card.title)}</h3>
                <p>${escapeHtml(card.desc)}</p>
                <button class="card-btn" type="button" data-action="${escapeHtml(card.title)}">Explore</button>
            </article>`).join('\n');

    const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${safeTitle}</title>
    <link rel="stylesheet" href="styles.css">
</head>
<body>
    <header class="topbar">
        <div class="brand">
            <span class="brand-dot"></span>
            <span>${safeTitle}</span>
        </div>
        <div class="topbar-actions">
            <span class="mode-pill">${badge}</span>
            <button id="theme-toggle" class="ghost-btn" type="button">Light Mode</button>
        </div>
    </header>

    <main class="container">
        <section class="hero">
            <p class="eyebrow">Generated by AI Command Center</p>
            <h1>${safeTitle}</h1>
            <p class="prompt-echo">${safePrompt}</p>
            <div class="hero-actions">
                <button id="cta-primary" class="primary-btn" type="button">Try Interactive Action</button>
                <button id="cta-reset" class="ghost-btn" type="button">Reset Feedback</button>
            </div>
            <div id="status-banner" class="status-banner" role="status" aria-live="polite">
                Ready — configure GEMINI_API_KEY or OPENAI_API_KEY in .env for custom AI code generation.
            </div>
        </section>

        <section class="grid">
${cardsHtml}
        </section>
    </main>

    <footer class="footer">
        <p>Demo scaffold generated locally without an external LLM key. Add your key in <code>.env</code> to enable real AI generation.</p>
    </footer>

    <script src="app.js"></script>
</body>
</html>
`;

    const stylesCss = `:root {
    --bg: #070b14;
    --surface: #0f172a;
    --surface-border: rgba(148, 163, 184, 0.18);
    --text: #e2e8f0;
    --muted: #94a3b8;
    --accent: ${accent};
    --accent-2: ${accent2};
}

body.light {
    --bg: #f8fafc;
    --surface: #ffffff;
    --surface-border: rgba(15, 23, 42, 0.12);
    --text: #0f172a;
    --muted: #475569;
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: radial-gradient(circle at top right, color-mix(in srgb, var(--accent) 16%, transparent), transparent 45%), var(--bg);
    color: var(--text);
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    transition: background 200ms ease, color 200ms ease;
}

.topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 18px 28px;
    border-bottom: 1px solid var(--surface-border);
    backdrop-filter: blur(12px);
}

.brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 700;
    font-size: 16px;
}

.brand-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    box-shadow: 0 0 12px var(--accent);
}

.topbar-actions {
    display: flex;
    align-items: center;
    gap: 10px;
}

.mode-pill {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    padding: 4px 10px;
    border-radius: 999px;
    color: var(--accent);
    border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
}

.container {
    width: 100%;
    max-width: 1020px;
    margin: 0 auto;
    padding: 48px 24px 64px;
    flex: 1;
}

.hero {
    text-align: center;
    margin-bottom: 48px;
}

.eyebrow {
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: var(--accent);
    margin-bottom: 12px;
    font-weight: 600;
}

.hero h1 {
    font-size: clamp(2rem, 5vw, 3.25rem);
    line-height: 1.1;
    margin-bottom: 16px;
    background: linear-gradient(135deg, var(--text), var(--accent));
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
}

.prompt-echo {
    max-width: 680px;
    margin: 0 auto 24px;
    color: var(--muted);
    font-size: 16px;
    line-height: 1.6;
}

.hero-actions {
    display: flex;
    justify-content: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 20px;
}

.primary-btn, .ghost-btn, .card-btn {
    border-radius: 10px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    padding: 10px 18px;
    transition: transform 150ms ease, opacity 150ms ease, border-color 150ms ease;
}

.primary-btn {
    border: none;
    color: #fff;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
}

.ghost-btn, .card-btn {
    background: transparent;
    color: var(--text);
    border: 1px solid var(--surface-border);
}

.primary-btn:hover, .ghost-btn:hover, .card-btn:hover {
    transform: translateY(-1px);
    border-color: var(--accent);
}

.status-banner {
    display: inline-block;
    padding: 10px 16px;
    border-radius: 10px;
    border: 1px solid var(--surface-border);
    background: var(--surface);
    color: var(--muted);
    font-size: 13px;
}

.grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 18px;
}

.feature-card {
    background: var(--surface);
    border: 1px solid var(--surface-border);
    border-radius: 16px;
    padding: 24px;
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.card-index {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    color: var(--accent);
    font-weight: 700;
}

.feature-card h3 {
    font-size: 18px;
}

.feature-card p {
    color: var(--muted);
    font-size: 14px;
    line-height: 1.55;
    flex: 1;
}

.footer {
    text-align: center;
    padding: 20px 24px 28px;
    color: var(--muted);
    font-size: 12px;
    border-top: 1px solid var(--surface-border);
}

@media (max-width: 640px) {
    .topbar { flex-direction: column; gap: 12px; align-items: flex-start; }
}
`;

    const appJs = `document.addEventListener('DOMContentLoaded', () => {
    const body = document.body;
    const themeToggle = document.getElementById('theme-toggle');
    const banner = document.getElementById('status-banner');
    const primaryBtn = document.getElementById('cta-primary');
    const resetBtn = document.getElementById('cta-reset');
    let clicks = 0;

    themeToggle.addEventListener('click', () => {
        const isLight = body.classList.toggle('light');
        themeToggle.textContent = isLight ? 'Dark Mode' : 'Light Mode';
    });

    primaryBtn.addEventListener('click', () => {
        clicks += 1;
        banner.textContent = \`Interactive check passed (\${clicks} click\${clicks === 1 ? '' : 's'}). Live JS is working!\`;
    });

    resetBtn.addEventListener('click', () => {
        clicks = 0;
        banner.textContent = 'Ready — configure GEMINI_API_KEY or OPENAI_API_KEY in .env for custom AI code generation.';
    });

    document.querySelectorAll('.card-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            banner.textContent = \`Selected section: \${btn.dataset.action}\`;
        });
    });
});
`;

    return {
        title: cleanTitle,
        summary: `Demo mode scaffold generated for "${cleanTitle}" (${prompt.length} chars prompt).`,
        files: [
            { path: 'index.html', content: indexHtml },
            { path: 'styles.css', content: stylesCss },
            { path: 'app.js', content: appJs }
        ]
    };
}

async function generateWebsite({ prompt, projectName, config }) {
    if (config.activeProvider === 'gemini') {
        const result = await generateWithGemini(prompt, config);
        return { ...result, provider: 'gemini', model: config.geminiModel };
    }
    if (config.activeProvider === 'openai') {
        const result = await generateWithOpenAI(prompt, config);
        return { ...result, provider: 'openai', model: config.openaiModel };
    }
    const result = generateDemoSite(prompt, projectName);
    return { ...result, provider: 'demo', model: 'local-demo-template' };
}

module.exports = {
    extractJsonObject,
    generateDemoSite,
    generateWebsite
};
