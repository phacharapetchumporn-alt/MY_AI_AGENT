/* ============================================
   AI AGENT COMMAND CENTER - APPLICATION
   Three.js 3D Visualization + Agent Management
   ============================================ */

// ============================================================
// 0. SHARED UTILITIES
// ============================================================
const STORAGE_KEY = 'ai_command_center_state_v1';

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ============================================================
// 1. AGENT DATA STORE (CRUD-ready + localStorage persistence)
// ============================================================
class AgentStore {
    constructor() {
        this.agents = new Map();
        this.connections = [];
        this.listeners = new Set();
        this._nextId = 1;
    }

    subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    _notify(event, data) { this.listeners.forEach(fn => fn(event, data)); }

    saveToStorage() {
        try {
            const payload = {
                nextId: this._nextId,
                agents: this.getAllAgents(),
                connections: this.connections
            };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        } catch {
            // Ignore storage quota or private browsing errors
        }
    }

    loadFromStorage() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return false;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.agents) || parsed.agents.length === 0) {
                return false;
            }
            this.agents.clear();
            parsed.agents.forEach(agent => {
                if (agent && agent.id) this.agents.set(agent.id, agent);
            });
            this.connections = Array.isArray(parsed.connections)
                ? parsed.connections.filter(c => c && this.agents.has(c.from) && this.agents.has(c.to))
                : [];
            this._nextId = Math.max(
                Number(parsed.nextId) || 1,
                this.agents.size + 1
            );
            return true;
        } catch {
            return false;
        }
    }

    addAgent(agentData) {
        const id = `agent-${this._nextId++}`;
        const agent = {
            id,
            name: agentData.name || 'Unnamed Agent',
            role: agentData.role || 'General Purpose',
            type: agentData.type || 'processor',
            status: agentData.status || 'active',
            model: agentData.model || 'Custom LLM',
            description: agentData.description || '',
            stats: {
                cpu: Math.floor(Math.random() * 60) + 10,
                memory: Math.floor(Math.random() * 512) + 128,
                tasks: Math.floor(Math.random() * 500),
                uptime: Math.floor(Math.random() * 240) + 10,
                latency: Math.floor(Math.random() * 80) + 5
            },
            position: agentData.position || {
                x: (Math.random() - 0.5) * 12,
                y: (Math.random() - 0.5) * 8,
                z: (Math.random() - 0.5) * 12
            },
            createdAt: Date.now()
        };
        this.agents.set(id, agent);

        // Add requested connections
        if (agentData.connectTo) {
            agentData.connectTo.forEach(targetId => {
                if (this.agents.has(targetId)) {
                    this.connections.push({ from: id, to: targetId });
                }
            });
        }

        this._notify('agent-added', agent);
        return agent;
    }

    updateAgent(id, updates) {
        const agent = this.agents.get(id);
        if (!agent) return null;
        Object.assign(agent, updates);
        if (updates.stats) Object.assign(agent.stats, updates.stats);
        this._notify('agent-updated', agent);
        return agent;
    }

    deleteAgent(id) {
        const agent = this.agents.get(id);
        if (!agent) return false;
        this.agents.delete(id);
        this.connections = this.connections.filter(c => c.from !== id && c.to !== id);
        this._notify('agent-deleted', { id, agent });
        return true;
    }

    getAgent(id) { return this.agents.get(id); }
    getAllAgents() { return Array.from(this.agents.values()); }
    getConnections() { return [...this.connections]; }

    getAgentConnections(id) {
        return this.connections
            .filter(c => c.from === id || c.to === id)
            .map(c => c.from === id ? c.to : c.from)
            .map(cid => this.agents.get(cid))
            .filter(Boolean);
    }

    addConnection(fromId, toId) {
        const exists = this.connections.some(c =>
            (c.from === fromId && c.to === toId) || (c.from === toId && c.to === fromId)
        );
        if (!exists && this.agents.has(fromId) && this.agents.has(toId)) {
            this.connections.push({ from: fromId, to: toId });
            this._notify('connection-added', { from: fromId, to: toId });
        }
    }

    removeConnection(fromId, toId) {
        this.connections = this.connections.filter(c =>
            !((c.from === fromId && c.to === toId) || (c.from === toId && c.to === fromId))
        );
        this._notify('connection-removed', { from: fromId, to: toId });
    }
}

// ============================================================
// 2. MOCK DATA - Placeholder agents
// ============================================================
function loadMockData(store) {
    const mockAgents = [
        {
            name: 'Orchestrator Prime',
            role: 'Central Coordination & Routing',
            type: 'orchestrator',
            status: 'active',
            model: 'GPT-4 Turbo',
            description: 'Central orchestrator that coordinates task routing between all agents, manages workflow priorities, and handles load balancing across the system.',
            position: { x: 0, y: 0.5, z: 0 }
        },
        {
            name: 'Data Processor',
            role: 'Data Ingestion & ETL',
            type: 'processor',
            status: 'active',
            model: 'Custom Transformer',
            description: 'Handles raw data ingestion, transformation, and loading. Processes multiple data formats including JSON, CSV, XML, and streaming data.',
            position: { x: -5, y: 1, z: -3 }
        },
        {
            name: 'NLP Engine',
            role: 'Natural Language Processing',
            type: 'analyzer',
            status: 'active',
            model: 'Claude 3.5 Sonnet',
            description: 'Advanced NLP processing agent for text analysis, sentiment detection, entity extraction, and language understanding tasks.',
            position: { x: 4, y: 2, z: -4 }
        },
        {
            name: 'Vision Analyzer',
            role: 'Image & Video Analysis',
            type: 'analyzer',
            status: 'idle',
            model: 'GPT-4 Vision',
            description: 'Handles computer vision tasks including image classification, object detection, OCR, and video frame analysis.',
            position: { x: -4, y: -1, z: 4 }
        },
        {
            name: 'Decision Engine',
            role: 'Decision Making & Reasoning',
            type: 'orchestrator',
            status: 'active',
            model: 'o1-preview',
            description: 'Advanced reasoning agent for complex decision-making tasks. Uses chain-of-thought reasoning and multi-step planning.',
            position: { x: 5, y: -0.5, z: 3 }
        },
        {
            name: 'Response Generator',
            role: 'Content & Response Generation',
            type: 'generator',
            status: 'active',
            model: 'Claude 3 Opus',
            description: 'Generates structured responses, documents, reports, and formatted outputs based on processed data and decisions.',
            position: { x: 0, y: -2, z: 5 }
        },
        {
            name: 'Memory Vault',
            role: 'Long-term Memory & Knowledge',
            type: 'memory',
            status: 'active',
            model: 'Vector DB + RAG',
            description: 'Manages persistent knowledge storage, retrieval-augmented generation, context management, and conversation history.',
            position: { x: -3, y: 3, z: 0 }
        },
        {
            name: 'Security Guardian',
            role: 'Security & Compliance',
            type: 'guardian',
            status: 'active',
            model: 'Custom Guard Model',
            description: 'Monitors all agent interactions for security threats, enforces compliance rules, validates inputs/outputs, and manages access control.',
            position: { x: 3, y: 3, z: 1 }
        }
    ];

    const ids = [];
    mockAgents.forEach(a => {
        const agent = store.addAgent(a);
        ids.push(agent.id);
    });

    // Create mock connections (hub-spoke from Orchestrator + cross-connections)
    const orch = ids[0];
    // Orchestrator connects to everything
    for (let i = 1; i < ids.length; i++) {
        store.addConnection(orch, ids[i]);
    }
    // Additional connections
    store.addConnection(ids[1], ids[2]); // Data -> NLP
    store.addConnection(ids[2], ids[4]); // NLP -> Decision
    store.addConnection(ids[4], ids[5]); // Decision -> Response
    store.addConnection(ids[6], ids[2]); // Memory -> NLP
    store.addConnection(ids[6], ids[4]); // Memory -> Decision
    store.addConnection(ids[3], ids[4]); // Vision -> Decision
    store.addConnection(ids[1], ids[6]); // Data -> Memory
}

// ============================================================
// 3. THREE.JS 3D NETWORK VISUALIZATION
// ============================================================
class NetworkVisualization {
    constructor(canvas, store) {
        this.canvas = canvas;
        this.store = store;
        this.agentMeshes = new Map();
        this.connectionLines = [];
        this.particles = [];
        this.autoRotate = true;
        this.showParticles = true;
        this.selectedAgentId = null;
        this.hoveredAgentId = null;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.clock = new THREE.Clock();
        this._pointerDownPos = null;

        this._initScene();
        this._initLights();
        this._initBackground();
        this._buildNetwork();
        this._initEvents();
        this._animate();
    }

    _initScene() {
        const container = this.canvas.parentElement;
        const w = container.clientWidth;
        const h = container.clientHeight;

        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x060a14, 0.025);

        this.camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 200);
        this.camera.position.set(12, 8, 14);
        this.camera.lookAt(0, 0, 0);

        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: true
        });
        this.renderer.setSize(w, h);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setClearColor(0x060a14, 1);

        this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.autoRotate = true;
        this.controls.autoRotateSpeed = 0.4;
        this.controls.minDistance = 6;
        this.controls.maxDistance = 40;
        this.controls.maxPolarAngle = Math.PI * 0.85;

        window.addEventListener('resize', () => this._onResize());
    }

    _onResize() {
        const container = this.canvas.parentElement;
        const w = container.clientWidth;
        const h = container.clientHeight;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
    }

    _initLights() {
        const ambient = new THREE.AmbientLight(0x112244, 0.6);
        this.scene.add(ambient);

        const point1 = new THREE.PointLight(0x00f0ff, 0.8, 50);
        point1.position.set(10, 10, 10);
        this.scene.add(point1);

        const point2 = new THREE.PointLight(0x7c3aed, 0.6, 50);
        point2.position.set(-10, -5, -10);
        this.scene.add(point2);

        const point3 = new THREE.PointLight(0x00ff88, 0.3, 40);
        point3.position.set(0, 15, 0);
        this.scene.add(point3);
    }

    _initBackground() {
        // Grid on the floor
        const gridHelper = new THREE.GridHelper(40, 40, 0x0a2030, 0x0a1825);
        gridHelper.position.y = -5;
        gridHelper.material.opacity = 0.4;
        gridHelper.material.transparent = true;
        this.scene.add(gridHelper);

        // Floating particles in background
        const bgParticleCount = 300;
        const bgGeom = new THREE.BufferGeometry();
        const bgPositions = new Float32Array(bgParticleCount * 3);
        for (let i = 0; i < bgParticleCount * 3; i++) {
            bgPositions[i] = (Math.random() - 0.5) * 50;
        }
        bgGeom.setAttribute('position', new THREE.BufferAttribute(bgPositions, 3));
        const bgMat = new THREE.PointsMaterial({
            color: 0x00f0ff,
            size: 0.06,
            transparent: true,
            opacity: 0.4,
            sizeAttenuation: true
        });
        this.bgParticles = new THREE.Points(bgGeom, bgMat);
        this.scene.add(this.bgParticles);
    }

    _getTypeColor(type) {
        const colors = {
            orchestrator: 0x00f0ff,
            processor: 0x7c3aed,
            analyzer: 0x3b82f6,
            generator: 0x00ff88,
            guardian: 0xff3366,
            memory: 0xffb800,
            connector: 0xec4899
        };
        return colors[type] || 0x00f0ff;
    }

    _createAgentNode(agent) {
        const group = new THREE.Group();
        group.userData = { agentId: agent.id };

        const color = this._getTypeColor(agent.type);

        // Main sphere
        const geom = agent.type === 'orchestrator'
            ? new THREE.IcosahedronGeometry(0.7, 1)
            : new THREE.SphereGeometry(0.5, 24, 24);
        const mat = new THREE.MeshPhongMaterial({
            color: color,
            emissive: color,
            emissiveIntensity: 0.3,
            shininess: 80,
            transparent: true,
            opacity: 0.9
        });
        const mesh = new THREE.Mesh(geom, mat);
        group.add(mesh);

        // Outer ring for orchestrator
        if (agent.type === 'orchestrator') {
            const ringGeom = new THREE.TorusGeometry(1.1, 0.03, 8, 48);
            const ringMat = new THREE.MeshBasicMaterial({
                color: color,
                transparent: true,
                opacity: 0.5
            });
            const ring = new THREE.Mesh(ringGeom, ringMat);
            ring.rotation.x = Math.PI / 2;
            group.add(ring);

            const ring2 = new THREE.Mesh(
                new THREE.TorusGeometry(1.3, 0.02, 8, 48),
                new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.25 })
            );
            ring2.rotation.x = Math.PI / 3;
            ring2.rotation.y = Math.PI / 4;
            group.add(ring2);
        }

        // Glow sprite
        const spriteMat = new THREE.SpriteMaterial({
            color: color,
            transparent: true,
            opacity: 0.15,
            blending: THREE.AdditiveBlending
        });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.set(3, 3, 1);
        group.add(sprite);

        // Status indicator (small orbiting sphere)
        const statusColors = { active: 0x00ff88, idle: 0xffb800, error: 0xff3366, maintenance: 0x3b82f6 };
        const statusGeom = new THREE.SphereGeometry(0.08, 8, 8);
        const statusMat = new THREE.MeshBasicMaterial({
            color: statusColors[agent.status] || 0x00ff88
        });
        const statusMesh = new THREE.Mesh(statusGeom, statusMat);
        statusMesh.position.set(0.7, 0.5, 0);
        statusMesh.userData.isStatus = true;
        group.add(statusMesh);

        group.position.set(agent.position.x, agent.position.y, agent.position.z);
        this.scene.add(group);
        this.agentMeshes.set(agent.id, {
            group,
            mainMesh: mesh,
            material: mat,
            sprite,
            statusMesh,
            baseY: agent.position.y
        });

        return group;
    }

    updateAgentStatus(agentId, status) {
        const entry = this.agentMeshes.get(agentId);
        if (!entry || !entry.statusMesh) return;
        const statusColors = { active: 0x00ff88, idle: 0xffb800, error: 0xff3366, maintenance: 0x3b82f6 };
        entry.statusMesh.material.color.setHex(statusColors[status] || 0x00ff88);
    }

    _disposeObject(obj) {
        if (!obj) return;
        obj.traverse(child => {
            if (child.geometry && typeof child.geometry.dispose === 'function') {
                child.geometry.dispose();
            }
            if (child.material) {
                const materials = Array.isArray(child.material) ? child.material : [child.material];
                materials.forEach(m => {
                    if (m && typeof m.dispose === 'function') m.dispose();
                });
            }
        });
    }

    _createConnection(fromAgent, toAgent) {
        const fromPos = new THREE.Vector3(fromAgent.position.x, fromAgent.position.y, fromAgent.position.z);
        const toPos = new THREE.Vector3(toAgent.position.x, toAgent.position.y, toAgent.position.z);

        // Curved line using QuadraticBezierCurve3
        const mid = new THREE.Vector3().addVectors(fromPos, toPos).multiplyScalar(0.5);
        mid.y += 1.2;

        const curve = new THREE.QuadraticBezierCurve3(fromPos, mid, toPos);
        const points = curve.getPoints(40);
        const geom = new THREE.BufferGeometry().setFromPoints(points);

        const mat = new THREE.LineBasicMaterial({
            color: 0x00f0ff,
            transparent: true,
            opacity: 0.2
        });
        const line = new THREE.Line(geom, mat);
        this.scene.add(line);
        this.connectionLines.push({ line, curve, from: fromAgent.id, to: toAgent.id });

        // Create flowing particles along the connection (always created so toggle works after rebuild)
        this._createFlowParticles(curve, fromAgent.id, toAgent.id);
    }

    _createFlowParticles(curve, fromId, toId) {
        const particleCount = 3;
        for (let i = 0; i < particleCount; i++) {
            const geom = new THREE.SphereGeometry(0.04, 6, 6);
            const mat = new THREE.MeshBasicMaterial({
                color: 0x00f0ff,
                transparent: true,
                opacity: 0.8
            });
            const mesh = new THREE.Mesh(geom, mat);
            mesh.visible = this.showParticles;
            const t = i / particleCount;
            const point = curve.getPoint(t);
            mesh.position.copy(point);
            this.scene.add(mesh);
            this.particles.push({
                mesh,
                curve,
                t,
                speed: 0.18 + Math.random() * 0.22,
                from: fromId,
                to: toId
            });
        }
    }

    _buildNetwork() {
        // Clear & dispose existing GPU resources
        this.agentMeshes.forEach(({ group }) => {
            this.scene.remove(group);
            this._disposeObject(group);
        });
        this.agentMeshes.clear();
        this.connectionLines.forEach(({ line }) => {
            this.scene.remove(line);
            this._disposeObject(line);
        });
        this.connectionLines = [];
        this.particles.forEach(({ mesh }) => {
            this.scene.remove(mesh);
            this._disposeObject(mesh);
        });
        this.particles = [];

        // Build nodes
        const agents = this.store.getAllAgents();
        agents.forEach(agent => this._createAgentNode(agent));

        // Build connections
        const connections = this.store.getConnections();
        connections.forEach(conn => {
            const from = this.store.getAgent(conn.from);
            const to = this.store.getAgent(conn.to);
            if (from && to) this._createConnection(from, to);
        });
    }

    rebuildNetwork() {
        this._buildNetwork();
    }

    selectAgent(agentId) {
        // Deselect previous
        if (this.selectedAgentId && this.agentMeshes.has(this.selectedAgentId)) {
            const prev = this.agentMeshes.get(this.selectedAgentId);
            prev.material.emissiveIntensity = 0.3;
            prev.sprite.material.opacity = 0.15;
        }

        this.selectedAgentId = agentId;

        if (agentId && this.agentMeshes.has(agentId)) {
            const current = this.agentMeshes.get(agentId);
            current.material.emissiveIntensity = 0.7;
            current.sprite.material.opacity = 0.35;

            // Smooth camera look-at
            const agent = this.store.getAgent(agentId);
            if (agent) {
                this.controls.target.set(agent.position.x, agent.position.y, agent.position.z);
            }
        }

        // Highlight connections
        this.connectionLines.forEach(({ line, from, to }) => {
            const connected = agentId && (from === agentId || to === agentId);
            line.material.opacity = connected ? 0.6 : (agentId ? 0.05 : 0.2);
            if (connected) {
                line.material.color.setHex(0x00f0ff);
            }
        });
    }

    _initEvents() {
        this.canvas.addEventListener('pointerdown', (e) => {
            this._pointerDownPos = { x: e.clientX, y: e.clientY };
        });
        this.canvas.addEventListener('mousemove', (e) => this._onMouseMove(e));
        this.canvas.addEventListener('click', (e) => this._onClick(e));
    }

    _onMouseMove(e) {
        const rect = this.canvas.getBoundingClientRect();
        this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        this.raycaster.setFromCamera(this.mouse, this.camera);
        const meshes = [];
        this.agentMeshes.forEach(({ group }) => {
            group.children.forEach(child => {
                if (child.isMesh && !child.userData.isStatus) meshes.push(child);
            });
        });

        const intersects = this.raycaster.intersectObjects(meshes);
        const tooltip = document.getElementById('agent-tooltip');

        if (intersects.length > 0) {
            const parentGroup = intersects[0].object.parent;
            const agentId = parentGroup.userData.agentId;
            const agent = this.store.getAgent(agentId);

            if (agent && this.hoveredAgentId !== agentId) {
                this.hoveredAgentId = agentId;
                this.canvas.style.cursor = 'pointer';

                tooltip.style.display = 'block';
                tooltip.querySelector('.tooltip-name').textContent = agent.name;
                tooltip.querySelector('.tooltip-role').textContent = agent.role;
                const statusEl = tooltip.querySelector('.tooltip-status');
                statusEl.className = 'tooltip-status';
                statusEl.classList.add(`agent-status-dot`, agent.status);
                tooltip.querySelector('.tooltip-stats').innerHTML =
                    `CPU: ${agent.stats.cpu}% | Memory: ${agent.stats.memory}MB<br>Tasks: ${agent.stats.tasks} | Latency: ${agent.stats.latency}ms`;
            }

            if (tooltip.style.display === 'block') {
                const rawLeft = e.clientX - rect.left + 16;
                const rawTop = e.clientY - rect.top - 10;
                const maxLeft = Math.max(8, rect.width - tooltip.offsetWidth - 12);
                const maxTop = Math.max(8, rect.height - tooltip.offsetHeight - 12);
                tooltip.style.left = Math.min(rawLeft, maxLeft) + 'px';
                tooltip.style.top = Math.min(Math.max(8, rawTop), maxTop) + 'px';
            }
        } else {
            if (this.hoveredAgentId) {
                this.hoveredAgentId = null;
                this.canvas.style.cursor = 'default';
                tooltip.style.display = 'none';
            }
        }
    }

    _onClick(e) {
        if (this._pointerDownPos) {
            const dx = e.clientX - this._pointerDownPos.x;
            const dy = e.clientY - this._pointerDownPos.y;
            if (Math.hypot(dx, dy) > 6) return; // Ignore drags/orbiting
        }

        const rect = this.canvas.getBoundingClientRect();
        this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        this.raycaster.setFromCamera(this.mouse, this.camera);
        const meshes = [];
        this.agentMeshes.forEach(({ group }) => {
            group.children.forEach(child => {
                if (child.isMesh && !child.userData.isStatus) meshes.push(child);
            });
        });

        const intersects = this.raycaster.intersectObjects(meshes);
        if (intersects.length > 0) {
            const agentId = intersects[0].object.parent.userData.agentId;
            window.app.selectAgent(agentId);
        } else {
            window.app.selectAgent(null);
        }
    }

    _animate() {
        requestAnimationFrame(() => this._animate());
        const delta = Math.min(this.clock.getDelta(), 0.05);
        const elapsed = this.clock.getElapsedTime();

        this.controls.update();

        // Animate agent nodes around their base position (no drift)
        this.agentMeshes.forEach(({ group, mainMesh, statusMesh, baseY }) => {
            group.position.y = baseY + Math.sin(elapsed * 0.9 + group.position.x) * 0.14;
            mainMesh.rotation.y += delta * 0.25;

            if (statusMesh) {
                statusMesh.position.x = Math.cos(elapsed * 2) * 0.7;
                statusMesh.position.z = Math.sin(elapsed * 2) * 0.7;
            }
        });

        // Animate flow particles (frame-rate independent)
        if (this.showParticles) {
            this.particles.forEach(p => {
                p.t += p.speed * delta;
                if (p.t > 1) p.t -= 1;
                const point = p.curve.getPoint(p.t);
                p.mesh.position.copy(point);
                p.mesh.material.opacity = 0.5 + Math.sin(p.t * Math.PI) * 0.5;
            });
        }

        // Animate background particles
        if (this.bgParticles) {
            this.bgParticles.rotation.y += delta * 0.015;
            this.bgParticles.rotation.x += delta * 0.008;
        }

        this.renderer.render(this.scene, this.camera);
    }

    setAutoRotate(val) {
        this.autoRotate = val;
        this.controls.autoRotate = val;
    }

    toggleParticles() {
        this.showParticles = !this.showParticles;
        this.particles.forEach(p => {
            p.mesh.visible = this.showParticles;
        });
        return this.showParticles;
    }

    zoomIn() {
        this.camera.position.multiplyScalar(0.85);
    }

    zoomOut() {
        this.camera.position.multiplyScalar(1.15);
    }

    resetCamera() {
        this.camera.position.set(12, 8, 14);
        this.controls.target.set(0, 0, 0);
        this.controls.update();
    }
}


// ============================================================
// 4. UI CONTROLLER
// ============================================================
class AppController {
    constructor() {
        this.store = new AgentStore();
        this.visualization = null;
        this.selectedAgentId = null;
        this.editingAgentId = null;
        this.currentFilter = 'all';
        this.searchQuery = '';
        this.throughputData = [];
        this.logEntries = [];
        this.activityEntries = [];
        this._restartTimers = new Map();
        this.backendOnline = false;
        this.backendProvider = 'offline';
        this.activeProjectFiles = [];
        this.activeProjectId = null;
        this._eventSource = null;

        // Initialize (restore persisted state if present, otherwise load mock data)
        if (!this.store.loadFromStorage()) {
            loadMockData(this.store);
            this.store.saveToStorage();
        }
        this._initVisualization();
        this._initUI();
        this._initBuilder();
        this._initClock();
        this._initThroughputChart();
        this._generateMockLogs();
        this._generateMockActivity();
        this._startSimulation();
        this._renderAll();
        this._connectBackend();

        // Subscribe to store changes
        this.store.subscribe((event, data) => this._onStoreChange(event, data));
    }

    _initVisualization() {
        const canvas = document.getElementById('network-canvas');
        if (typeof THREE === 'undefined' || !THREE.OrbitControls) {
            const container = document.getElementById('canvas-container');
            if (canvas) canvas.style.display = 'none';
            const fallback = document.createElement('div');
            fallback.className = 'canvas-fallback';
            fallback.innerHTML = '<strong>3D Network Unavailable (Offline)</strong><span>Could not load Three.js CDN. Switch to <code>Agents</code>, <code>Builder</code>, <code>Flows</code>, or <code>Logs</code> to keep working.</span>';
            container.appendChild(fallback);
            return;
        }
        this.visualization = new NetworkVisualization(canvas, this.store);
    }

    _initUI() {
        // Navigation
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.addEventListener('click', () => this._switchView(btn.dataset.view));
        });

        // Search
        document.getElementById('agent-search').addEventListener('input', (e) => {
            this.searchQuery = e.target.value.toLowerCase();
            this._renderAgentList();
            if (document.getElementById('view-agents').classList.contains('active')) {
                this._renderAgentsGrid();
            }
        });

        // Filters
        document.querySelectorAll('.filter-tag').forEach(tag => {
            tag.addEventListener('click', () => {
                document.querySelectorAll('.filter-tag').forEach(t => t.classList.remove('active'));
                tag.classList.add('active');
                this.currentFilter = tag.dataset.filter;
                this._renderAgentList();
                if (document.getElementById('view-agents').classList.contains('active')) {
                    this._renderAgentsGrid();
                }
            });
        });

        // Add Agent buttons
        document.getElementById('btn-add-agent').addEventListener('click', () => this._openAddModal());
        document.getElementById('btn-add-agent-grid').addEventListener('click', () => this._openAddModal());

        // Modal
        document.getElementById('modal-close').addEventListener('click', () => this._closeModal());
        document.getElementById('modal-cancel').addEventListener('click', () => this._closeModal());
        document.getElementById('modal-save').addEventListener('click', () => this._saveAgent());
        document.getElementById('modal-overlay').addEventListener('click', (e) => {
            if (e.target === e.currentTarget) this._closeModal();
        });

        // Delete modal
        document.getElementById('delete-modal-close').addEventListener('click', () => this._closeDeleteModal());
        document.getElementById('delete-cancel').addEventListener('click', () => this._closeDeleteModal());
        document.getElementById('delete-confirm').addEventListener('click', () => this._confirmDelete());
        document.getElementById('delete-modal-overlay').addEventListener('click', (e) => {
            if (e.target === e.currentTarget) this._closeDeleteModal();
        });

        // Agent detail actions
        document.getElementById('btn-edit-agent').addEventListener('click', () => {
            if (this.selectedAgentId) this._openEditModal(this.selectedAgentId);
        });
        document.getElementById('btn-restart-agent').addEventListener('click', () => {
            if (this.selectedAgentId) this._restartAgent(this.selectedAgentId);
        });
        document.getElementById('btn-delete-agent').addEventListener('click', () => {
            if (this.selectedAgentId) this._openDeleteModal(this.selectedAgentId);
        });

        // Escape key closes open modals
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (document.getElementById('modal-overlay').style.display !== 'none') {
                    this._closeModal();
                }
                if (document.getElementById('delete-modal-overlay').style.display !== 'none') {
                    this._closeDeleteModal();
                }
            }
        });

        // Canvas controls
        document.getElementById('btn-zoom-in').addEventListener('click', () => this.visualization?.zoomIn());
        document.getElementById('btn-zoom-out').addEventListener('click', () => this.visualization?.zoomOut());
        document.getElementById('btn-reset-camera').addEventListener('click', () => this.visualization?.resetCamera());
        document.getElementById('btn-auto-rotate').addEventListener('click', (e) => {
            if (!this.visualization) return;
            const btn = e.currentTarget;
            btn.classList.toggle('active');
            this.visualization.setAutoRotate(btn.classList.contains('active'));
        });
        document.getElementById('btn-toggle-particles').addEventListener('click', (e) => {
            if (!this.visualization) return;
            const btn = e.currentTarget;
            const showing = this.visualization.toggleParticles();
            btn.classList.toggle('active', showing);
        });

        // Logs clear
        document.getElementById('btn-clear-logs').addEventListener('click', () => {
            this.logEntries = [];
            this._renderLogs();
        });

        // Pipeline mini dots
        this._renderPipelineMini();
    }

    _switchView(view) {
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        document.querySelector(`[data-view="${view}"]`).classList.add('active');

        document.querySelectorAll('.view-panel').forEach(p => p.classList.remove('active'));
        document.getElementById(`view-${view}`).classList.add('active');

        if (view === 'agents') this._renderAgentsGrid();
        if (view === 'flows') this._renderFlows();
        if (view === 'logs') this._renderLogs();
        if (view === 'builder' && this.backendOnline) this._loadProjects();

        // Trigger resize for canvas
        if (view === 'network' && this.visualization) {
            setTimeout(() => this.visualization._onResize(), 50);
        }
    }

    selectAgent(agentId) {
        this.selectedAgentId = agentId;
        if (this.visualization) this.visualization.selectAgent(agentId);
        this._renderAgentList();
        this._renderAgentDetail();
    }

    _getFilteredAgents() {
        let agents = this.store.getAllAgents();
        if (this.currentFilter !== 'all') {
            agents = agents.filter(a => a.status === this.currentFilter);
        }
        if (this.searchQuery) {
            agents = agents.filter(a =>
                a.name.toLowerCase().includes(this.searchQuery) ||
                a.role.toLowerCase().includes(this.searchQuery)
            );
        }
        return agents;
    }

    // ---- RENDERING ----
    _renderAll() {
        this._renderAgentList();
        this._renderMetrics();
        this._renderAgentDetail();
        this._updateHeaderStats();
    }

    _renderAgentList() {
        const container = document.getElementById('agent-list');
        const agents = this._getFilteredAgents();

        container.innerHTML = agents.map(agent => `
            <div class="agent-list-item ${this.selectedAgentId === agent.id ? 'selected' : ''}"
                 data-agent-id="${escapeHtml(agent.id)}">
                <div class="agent-avatar type-${escapeHtml(agent.type)}">
                    ${escapeHtml(agent.name.charAt(0))}
                </div>
                <div class="agent-info">
                    <div class="agent-name">${escapeHtml(agent.name)}</div>
                    <div class="agent-role-text">${escapeHtml(agent.role)}</div>
                </div>
                <div class="agent-status-dot ${escapeHtml(agent.status)}"></div>
            </div>
        `).join('');

        // Click handlers
        container.querySelectorAll('.agent-list-item').forEach(item => {
            item.addEventListener('click', () => {
                this.selectAgent(item.dataset.agentId);
            });
        });
    }

    _renderMetrics() {
        const agents = this.store.getAllAgents();
        const connections = this.store.getConnections();

        document.getElementById('metric-total-agents').textContent = agents.length;
        document.getElementById('metric-active-connections').textContent = connections.length;
        document.getElementById('metric-tasks-processed').textContent = Math.floor(Math.random() * 200 + 800);
        document.getElementById('metric-avg-latency').textContent = Math.floor(Math.random() * 30 + 15) + 'ms';

        const maxAgents = 20;
        document.getElementById('bar-agents').style.width = Math.min(100, (agents.length / maxAgents) * 100) + '%';
        document.getElementById('bar-connections').style.width = Math.min(100, (connections.length / 20) * 100) + '%';
        document.getElementById('bar-tasks').style.width = Math.floor(Math.random() * 40 + 50) + '%';
        document.getElementById('bar-latency').style.width = Math.floor(Math.random() * 30 + 20) + '%';
    }

    _renderAgentDetail() {
        const panel = document.getElementById('agent-detail-panel');
        if (!this.selectedAgentId) {
            panel.style.display = 'none';
            return;
        }

        const agent = this.store.getAgent(this.selectedAgentId);
        if (!agent) {
            panel.style.display = 'none';
            return;
        }

        panel.style.display = 'block';

        const avatar = document.getElementById('detail-avatar');
        avatar.className = `detail-avatar agent-avatar type-${agent.type}`;
        avatar.textContent = agent.name.charAt(0);

        document.getElementById('detail-name').textContent = agent.name;
        document.getElementById('detail-role').textContent = agent.role;

        const badge = document.getElementById('detail-status');
        badge.textContent = agent.status.toUpperCase();
        badge.className = `detail-badge ${agent.status}`;

        document.getElementById('detail-cpu').textContent = agent.stats.cpu + '%';
        document.getElementById('detail-memory').textContent = agent.stats.memory + ' MB';
        document.getElementById('detail-tasks').textContent = agent.stats.tasks;
        document.getElementById('detail-uptime-val').textContent = agent.stats.uptime + 'h';

        const connections = this.store.getAgentConnections(this.selectedAgentId);
        const connList = document.getElementById('detail-connections');
        if (connections.length > 0) {
            connList.innerHTML = connections.map(c =>
                `<span class="detail-connection-tag">${escapeHtml(c.name)}</span>`
            ).join('');
        } else {
            connList.innerHTML = '<span class="detail-connection-tag">No connections</span>';
        }
    }

    _renderAgentsGrid() {
        const container = document.getElementById('agents-grid');
        const agents = this._getFilteredAgents();

        container.innerHTML = agents.map(agent => `
            <div class="agent-card" data-agent-id="${escapeHtml(agent.id)}">
                <div class="agent-card-header">
                    <div class="agent-card-avatar agent-avatar type-${escapeHtml(agent.type)}">${escapeHtml(agent.name.charAt(0))}</div>
                    <div class="agent-card-info">
                        <div class="agent-card-name">${escapeHtml(agent.name)}</div>
                        <div class="agent-card-role">${escapeHtml(agent.role)}</div>
                    </div>
                    <span class="agent-card-badge ${escapeHtml(agent.status)}">${escapeHtml(agent.status)}</span>
                </div>
                <div class="agent-card-desc">${escapeHtml(agent.description || 'No description provided.')}</div>
                <div class="agent-card-stats">
                    <div class="agent-card-stat">
                        <div class="agent-card-stat-value">${escapeHtml(agent.stats.cpu)}%</div>
                        <div class="agent-card-stat-label">CPU</div>
                    </div>
                    <div class="agent-card-stat">
                        <div class="agent-card-stat-value">${escapeHtml(agent.stats.memory)}</div>
                        <div class="agent-card-stat-label">MB RAM</div>
                    </div>
                    <div class="agent-card-stat">
                        <div class="agent-card-stat-value">${escapeHtml(agent.stats.tasks)}</div>
                        <div class="agent-card-stat-label">Tasks</div>
                    </div>
                </div>
                <div class="agent-card-footer">
                    <span class="agent-card-model">${escapeHtml(agent.model)}</span>
                    <div class="agent-card-actions">
                        <button class="btn-icon edit-card-btn" data-id="${escapeHtml(agent.id)}" title="Edit">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </button>
                        <button class="btn-icon delete-card-btn" data-id="${escapeHtml(agent.id)}" title="Delete" style="color: var(--red-dim);">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                        </button>
                    </div>
                </div>
            </div>
        `).join('');

        container.querySelectorAll('.edit-card-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this._openEditModal(btn.dataset.id);
            });
        });

        container.querySelectorAll('.delete-card-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this._openDeleteModal(btn.dataset.id);
            });
        });

        container.querySelectorAll('.agent-card').forEach(card => {
            card.addEventListener('click', () => {
                this.selectAgent(card.dataset.agentId);
                this._switchView('network');
            });
        });
    }

    _renderFlows() {
        const container = document.getElementById('flows-container');
        const flows = this._getMockFlows();

        container.innerHTML = flows.map(flow => `
            <div class="flow-pipeline">
                <div class="flow-pipeline-header">
                    <div class="flow-pipeline-title">${flow.name}</div>
                    <span class="flow-pipeline-status running">${flow.status}</span>
                </div>
                <div class="flow-stages">
                    ${flow.stages.map((stage, i) => `
                        <div class="flow-stage">
                            <div class="flow-stage-icon agent-avatar type-${stage.type}" style="width:32px;height:32px;font-size:12px;">
                                ${stage.name.charAt(0)}
                            </div>
                            <div class="flow-stage-name">${stage.name}</div>
                            <div class="flow-stage-latency">${stage.latency}ms</div>
                        </div>
                        ${i < flow.stages.length - 1 ? `
                            <div class="flow-arrow flow-arrow-animated">
                                <svg viewBox="0 0 28 28" fill="none">
                                    <path d="M5 14h18m-6-6l6 6-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                            </div>
                        ` : ''}
                    `).join('')}
                </div>
            </div>
        `).join('');
    }

    _getMockFlows() {
        return [
            {
                name: 'User Query Processing Pipeline',
                status: 'Running',
                stages: [
                    { name: 'Security Guardian', type: 'guardian', latency: 12 },
                    { name: 'Orchestrator', type: 'orchestrator', latency: 8 },
                    { name: 'NLP Engine', type: 'analyzer', latency: 45 },
                    { name: 'Memory Vault', type: 'memory', latency: 22 },
                    { name: 'Decision Engine', type: 'orchestrator', latency: 38 },
                    { name: 'Response Gen', type: 'generator', latency: 56 }
                ]
            },
            {
                name: 'Data Ingestion Pipeline',
                status: 'Running',
                stages: [
                    { name: 'Data Processor', type: 'processor', latency: 18 },
                    { name: 'NLP Engine', type: 'analyzer', latency: 40 },
                    { name: 'Memory Vault', type: 'memory', latency: 15 },
                    { name: 'Orchestrator', type: 'orchestrator', latency: 6 }
                ]
            },
            {
                name: 'Visual Analysis Pipeline',
                status: 'Running',
                stages: [
                    { name: 'Security Guardian', type: 'guardian', latency: 10 },
                    { name: 'Vision Analyzer', type: 'analyzer', latency: 120 },
                    { name: 'Decision Engine', type: 'orchestrator', latency: 35 },
                    { name: 'Response Gen', type: 'generator', latency: 48 }
                ]
            }
        ];
    }

    _renderLogs() {
        const container = document.getElementById('logs-container');
        container.innerHTML = this.logEntries.map(log => `
            <div class="log-entry">
                <span class="log-timestamp">${escapeHtml(log.time)}</span>
                <span class="log-level ${escapeHtml(log.level)}">${escapeHtml(log.level)}</span>
                <span class="log-source">[${escapeHtml(log.source)}]</span>
                <span class="log-message">${escapeHtml(log.message)}</span>
            </div>
        `).join('');
        container.scrollTop = container.scrollHeight;
    }

    _generateMockLogs() {
        const sources = ['Orchestrator', 'NLP Engine', 'Data Processor', 'Memory Vault', 'Security Guardian', 'Decision Engine', 'System'];
        const messages = [
            { level: 'info', msg: 'Processing incoming request batch #4821' },
            { level: 'info', msg: 'Agent heartbeat check completed successfully' },
            { level: 'success', msg: 'Task pipeline executed in 142ms' },
            { level: 'info', msg: 'Connection pool refreshed: 12 active connections' },
            { level: 'warn', msg: 'Memory usage approaching 80% threshold' },
            { level: 'info', msg: 'Model inference completed: 95.2% confidence' },
            { level: 'success', msg: 'Data batch processed: 1,247 records ingested' },
            { level: 'debug', msg: 'Cache hit ratio: 87.3% (optimal range)' },
            { level: 'info', msg: 'Routing decision: forwarded to NLP Engine' },
            { level: 'success', msg: 'Response generated and validated successfully' },
            { level: 'info', msg: 'Vector embedding stored: dim=1536' },
            { level: 'warn', msg: 'Retry attempt 2/3 for external API call' },
            { level: 'info', msg: 'Load balancer rebalanced: 3 agents updated' },
            { level: 'success', msg: 'Security scan passed: no threats detected' },
            { level: 'error', msg: 'Timeout on downstream service (retrying...)' },
            { level: 'info', msg: 'Context window optimized: 4,096 tokens' },
            { level: 'success', msg: 'Knowledge graph updated: 23 new relations' },
            { level: 'debug', msg: 'Garbage collection completed: 12MB freed' },
        ];

        for (let i = 0; i < 40; i++) {
            const m = messages[Math.floor(Math.random() * messages.length)];
            const src = sources[Math.floor(Math.random() * sources.length)];
            const hour = Math.floor(Math.random() * 24);
            const min = Math.floor(Math.random() * 60);
            const sec = Math.floor(Math.random() * 60);
            this.logEntries.push({
                time: `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`,
                level: m.level,
                source: src,
                message: m.msg
            });
        }

        this.logEntries.sort((a, b) => a.time.localeCompare(b.time));
    }

    _generateMockActivity() {
        const activities = [
            { icon: 'success', text: '<strong>Orchestrator Prime</strong> routed 42 tasks in the last minute', time: '2s ago' },
            { icon: 'info', text: '<strong>NLP Engine</strong> processed sentiment analysis batch', time: '15s ago' },
            { icon: 'warning', text: '<strong>Vision Analyzer</strong> entered idle state', time: '32s ago' },
            { icon: 'success', text: '<strong>Memory Vault</strong> synced 128 knowledge entries', time: '1m ago' },
            { icon: 'info', text: '<strong>Security Guardian</strong> completed scan cycle', time: '2m ago' },
            { icon: 'success', text: '<strong>Data Processor</strong> ingested 2.4GB dataset', time: '3m ago' },
            { icon: 'info', text: '<strong>Decision Engine</strong> resolved 15 routing conflicts', time: '5m ago' },
            { icon: 'error', text: '<strong>External API</strong> returned 503 (auto-retrying)', time: '7m ago' },
        ];

        const container = document.getElementById('activity-list');
        container.innerHTML = activities.map(a => `
            <div class="activity-item">
                <div class="activity-icon ${a.icon}">
                    ${a.icon === 'success' ? '✓' : a.icon === 'warning' ? '!' : a.icon === 'error' ? '✕' : 'ℹ'}
                </div>
                <div class="activity-content">
                    <div class="activity-text">${a.text}</div>
                    <div class="activity-time">${a.time}</div>
                </div>
            </div>
        `).join('');
    }

    _updateHeaderStats() {
        document.getElementById('header-agent-count').textContent = this.store.getAllAgents().length;
    }

    _renderPipelineMini() {
        const container = document.getElementById('pipeline-mini');
        let dots = '';
        for (let i = 0; i < 20; i++) {
            dots += `<div class="pipeline-dot" style="animation-delay: ${i * 0.1}s"></div>`;
        }
        container.innerHTML = dots;
    }

    // ---- MODAL OPERATIONS ----
    _openAddModal() {
        this.editingAgentId = null;
        document.getElementById('modal-title').textContent = 'Add New Agent';
        document.getElementById('agent-name-input').value = '';
        document.getElementById('agent-role-input').value = '';
        document.getElementById('agent-type-input').value = 'processor';
        document.getElementById('agent-status-input').value = 'active';
        document.getElementById('agent-model-input').value = '';
        document.getElementById('agent-desc-input').value = '';
        this._populateConnectionCheckboxes();
        document.getElementById('modal-overlay').style.display = 'flex';
    }

    _openEditModal(agentId) {
        const agent = this.store.getAgent(agentId);
        if (!agent) return;

        this.editingAgentId = agentId;
        document.getElementById('modal-title').textContent = 'Edit Agent';
        document.getElementById('agent-name-input').value = agent.name;
        document.getElementById('agent-role-input').value = agent.role;
        document.getElementById('agent-type-input').value = agent.type;
        document.getElementById('agent-status-input').value = agent.status;
        document.getElementById('agent-model-input').value = agent.model;
        document.getElementById('agent-desc-input').value = agent.description;
        this._populateConnectionCheckboxes(agentId);
        document.getElementById('modal-overlay').style.display = 'flex';
    }

    _populateConnectionCheckboxes(excludeId = null) {
        const container = document.getElementById('connection-checkboxes');
        const agents = this.store.getAllAgents().filter(a => a.id !== excludeId);
        const currentConnections = excludeId ? this.store.getAgentConnections(excludeId).map(a => a.id) : [];

        container.innerHTML = agents.map(a => {
            const checked = currentConnections.includes(a.id);
            return `
                <label class="connection-checkbox ${checked ? 'checked' : ''}" data-agent-id="${escapeHtml(a.id)}">
                    <input type="checkbox" ${checked ? 'checked' : ''}>
                    ${escapeHtml(a.name)}
                </label>
            `;
        }).join('');

        // Use native checkbox change event to avoid double-toggle from wrapping <label>
        container.querySelectorAll('.connection-checkbox input').forEach(input => {
            input.addEventListener('change', () => {
                input.closest('.connection-checkbox').classList.toggle('checked', input.checked);
            });
        });
    }

    _closeModal() {
        document.getElementById('modal-overlay').style.display = 'none';
        this.editingAgentId = null;
    }

    _saveAgent() {
        const name = document.getElementById('agent-name-input').value.trim();
        const role = document.getElementById('agent-role-input').value.trim();
        const type = document.getElementById('agent-type-input').value;
        const status = document.getElementById('agent-status-input').value;
        const model = document.getElementById('agent-model-input').value.trim();
        const description = document.getElementById('agent-desc-input').value.trim();

        if (!name) {
            this._showToast('Please enter an agent name', 'warning');
            return;
        }

        // Get selected connections
        const connectTo = [];
        document.querySelectorAll('#connection-checkboxes .connection-checkbox').forEach(cb => {
            if (cb.querySelector('input').checked) {
                connectTo.push(cb.dataset.agentId);
            }
        });

        if (this.editingAgentId) {
            // Update existing agent
            const agent = this.store.getAgent(this.editingAgentId);
            this.store.updateAgent(this.editingAgentId, {
                name, role, type, status, model, description
            });

            // Update connections: remove old, add new
            const currentConns = this.store.getAgentConnections(this.editingAgentId).map(a => a.id);
            currentConns.forEach(cid => {
                if (!connectTo.includes(cid)) {
                    this.store.removeConnection(this.editingAgentId, cid);
                }
            });
            connectTo.forEach(cid => {
                this.store.addConnection(this.editingAgentId, cid);
            });

            this._showToast(`Agent "${name}" updated successfully`, 'success');
        } else {
            // Add new agent
            this.store.addAgent({ name, role, type, status, model, description, connectTo });
            this._showToast(`Agent "${name}" added successfully`, 'success');
        }

        this._closeModal();
        if (this.visualization) this.visualization.rebuildNetwork();
        this._renderAll();
        if (document.getElementById('view-agents').classList.contains('active')) {
            this._renderAgentsGrid();
        }
    }

    _openDeleteModal(agentId) {
        const agent = this.store.getAgent(agentId);
        if (!agent) return;
        this._deletingAgentId = agentId;
        document.getElementById('delete-agent-name').textContent = agent.name;
        document.getElementById('delete-modal-overlay').style.display = 'flex';
    }

    _closeDeleteModal() {
        document.getElementById('delete-modal-overlay').style.display = 'none';
        this._deletingAgentId = null;
    }

    _confirmDelete() {
        if (!this._deletingAgentId) return;
        const targetId = this._deletingAgentId;
        const agent = this.store.getAgent(targetId);
        const name = agent ? agent.name : 'Unknown';

        if (this._restartTimers.has(targetId)) {
            clearTimeout(this._restartTimers.get(targetId));
            this._restartTimers.delete(targetId);
        }

        this.store.deleteAgent(targetId);
        if (this.selectedAgentId === targetId) {
            this.selectedAgentId = null;
        }

        this._closeDeleteModal();
        if (this.visualization) this.visualization.rebuildNetwork();
        this._renderAll();
        if (document.getElementById('view-agents').classList.contains('active')) {
            this._renderAgentsGrid();
        }
        this._showToast(`Agent "${name}" deleted`, 'info');
    }

    _restartAgent(agentId) {
        const agent = this.store.getAgent(agentId);
        if (!agent) return;

        if (this._restartTimers.has(agentId)) {
            clearTimeout(this._restartTimers.get(agentId));
        }

        this.store.updateAgent(agentId, { status: 'maintenance' });
        if (this.visualization) this.visualization.updateAgentStatus(agentId, 'maintenance');
        this._showToast(`Restarting "${agent.name}"...`, 'info');

        const timerId = setTimeout(() => {
            this._restartTimers.delete(agentId);
            const current = this.store.getAgent(agentId);
            if (!current) return;
            this.store.updateAgent(agentId, { status: 'active' });
            if (this.visualization) this.visualization.updateAgentStatus(agentId, 'active');
            this._showToast(`"${current.name}" restarted successfully`, 'success');
        }, 2000);
        this._restartTimers.set(agentId, timerId);
    }

    // ---- TOASTS ----
    _showToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `
            <span class="toast-icon">${escapeHtml(icons[type] || 'ℹ')}</span>
            <span class="toast-message">${escapeHtml(message)}</span>
            <button class="toast-close" type="button" aria-label="Close notification">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
        `;
        const closeBtn = toast.querySelector('.toast-close');
        closeBtn.addEventListener('click', () => {
            toast.classList.add('removing');
            setTimeout(() => toast.remove(), 300);
        });
        container.appendChild(toast);
        setTimeout(() => {
            if (!toast.isConnected) return;
            toast.classList.add('removing');
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    }

    // ---- CLOCK ----
    _initClock() {
        const update = () => {
            const now = new Date();
            document.getElementById('system-clock').textContent =
                now.toTimeString().split(' ')[0];
        };
        update();
        setInterval(update, 1000);
    }

    // ---- THROUGHPUT CHART ----
    _initThroughputChart() {
        this.chartCanvas = document.getElementById('throughput-chart');
        this.chartCtx = this.chartCanvas.getContext('2d');

        // Initialize data
        for (let i = 0; i < 60; i++) {
            this.throughputData.push(Math.floor(Math.random() * 60 + 40));
        }

        this._drawChart();
    }

    _drawChart() {
        const ctx = this.chartCtx;
        const canvas = this.chartCanvas;
        const w = canvas.width;
        const h = canvas.height;
        const data = this.throughputData;

        ctx.clearRect(0, 0, w, h);

        // Background grid
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.05)';
        ctx.lineWidth = 0.5;
        for (let y = 0; y < h; y += 20) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }

        // Fill gradient
        const gradient = ctx.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, 'rgba(0, 240, 255, 0.15)');
        gradient.addColorStop(1, 'rgba(0, 240, 255, 0)');

        const max = Math.max(...data) * 1.2;
        const stepX = w / (data.length - 1);

        // Fill area
        ctx.beginPath();
        ctx.moveTo(0, h);
        data.forEach((val, i) => {
            const x = i * stepX;
            const y = h - (val / max) * h;
            if (i === 0) ctx.lineTo(x, y);
            else {
                const prevX = (i - 1) * stepX;
                const prevY = h - (data[i - 1] / max) * h;
                const cpX = (prevX + x) / 2;
                ctx.bezierCurveTo(cpX, prevY, cpX, y, x, y);
            }
        });
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = gradient;
        ctx.fill();

        // Line
        ctx.beginPath();
        data.forEach((val, i) => {
            const x = i * stepX;
            const y = h - (val / max) * h;
            if (i === 0) ctx.moveTo(x, y);
            else {
                const prevX = (i - 1) * stepX;
                const prevY = h - (data[i - 1] / max) * h;
                const cpX = (prevX + x) / 2;
                ctx.bezierCurveTo(cpX, prevY, cpX, y, x, y);
            }
        });
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Glow effect
        ctx.beginPath();
        data.forEach((val, i) => {
            const x = i * stepX;
            const y = h - (val / max) * h;
            if (i === 0) ctx.moveTo(x, y);
            else {
                const prevX = (i - 1) * stepX;
                const prevY = h - (data[i - 1] / max) * h;
                const cpX = (prevX + x) / 2;
                ctx.bezierCurveTo(cpX, prevY, cpX, y, x, y);
            }
        });
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.2)';
        ctx.lineWidth = 4;
        ctx.stroke();

        // Latest value dot
        const lastVal = data[data.length - 1];
        const lastX = w;
        const lastY = h - (lastVal / max) * h;
        ctx.beginPath();
        ctx.arc(lastX - 2, lastY, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#00f0ff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(lastX - 2, lastY, 6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 240, 255, 0.2)';
        ctx.fill();
    }

    // ---- SIMULATION (Mock real-time updates) ----
    _startSimulation() {
        // Update throughput chart
        setInterval(() => {
            this.throughputData.shift();
            this.throughputData.push(Math.floor(Math.random() * 60 + 40));
            this._drawChart();
        }, 1000);

        // Update metrics
        setInterval(() => {
            this._renderMetrics();
        }, 3000);

        // Update flow rate
        setInterval(() => {
            document.getElementById('flow-rate').textContent =
                (Math.floor(Math.random() * 400 + 1000)).toLocaleString();
            document.getElementById('success-rate').textContent =
                (98 + Math.random() * 1.9).toFixed(1) + '%';
        }, 2000);

        // Simulate agent stat changes
        setInterval(() => {
            this.store.getAllAgents().forEach(agent => {
                agent.stats.cpu = Math.max(5, Math.min(95, agent.stats.cpu + Math.floor(Math.random() * 11) - 5));
                agent.stats.tasks = agent.stats.tasks + Math.floor(Math.random() * 5);
            });
            if (this.selectedAgentId) {
                this._renderAgentDetail();
            }
        }, 5000);
    }

    _onStoreChange(event, data) {
        this.store.saveToStorage();
        this._renderAll();
        if (document.getElementById('view-agents').classList.contains('active')) {
            this._renderAgentsGrid();
        }
    }

    // ---- AUTONOMOUS WEB BUILDER (Backend MVP + SSE) ----
    _initBuilder() {
        const buildBtn = document.getElementById('btn-build-website');
        const refreshBtn = document.getElementById('btn-refresh-projects');
        if (!buildBtn) return;

        buildBtn.addEventListener('click', () => this._startWebsiteBuild());
        refreshBtn.addEventListener('click', () => this._loadProjects());

        document.querySelectorAll('.builder-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.builder-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                const mode = tab.dataset.outputTab;
                document.getElementById('builder-preview-wrap').style.display = mode === 'preview' ? 'block' : 'none';
                document.getElementById('builder-code-wrap').style.display = mode === 'code' ? 'flex' : 'none';
            });
        });
    }

    async _connectBackend() {
        const badge = document.getElementById('builder-mode-badge');
        const envTag = document.getElementById('env-mode-tag');
        if (window.location.protocol === 'file:') {
            badge.textContent = 'Offline · Static File';
            badge.className = 'builder-mode-badge offline';
            envTag.textContent = 'STATIC / MOCK';
            return;
        }
        try {
            const res = await fetch('/api/health', { cache: 'no-store' });
            if (!res.ok) throw new Error('Health check failed');
            const info = await res.json();
            this.backendOnline = true;
            this.backendProvider = info.provider;

            if (info.provider === 'demo') {
                badge.textContent = 'Engine Online · Demo Mode';
                badge.className = 'builder-mode-badge demo';
                envTag.textContent = 'DEMO ENGINE';
            } else {
                badge.textContent = `Live · ${info.provider.toUpperCase()} (${info.model})`;
                badge.className = 'builder-mode-badge live';
                envTag.textContent = `LIVE · ${info.provider.toUpperCase()}`;
            }

            this._subscribeSSE();
            this._loadProjects();
        } catch {
            this.backendOnline = false;
            badge.textContent = 'Backend Offline · Run npm start';
            badge.className = 'builder-mode-badge offline';
            envTag.textContent = 'STATIC / MOCK';
        }
    }

    _subscribeSSE() {
        if (this._eventSource) this._eventSource.close();
        const source = new EventSource('/api/events');
        this._eventSource = source;

        source.addEventListener('log', (e) => {
            try {
                const entry = JSON.parse(e.data);
                this.logEntries.push(entry);
                if (this.logEntries.length > 200) this.logEntries.shift();
                if (document.getElementById('view-logs').classList.contains('active')) {
                    this._renderLogs();
                }
                this._prependLiveActivity(entry);
            } catch {
                // Ignore malformed event
            }
        });

        source.addEventListener('agent-status', (e) => {
            try {
                const { agentRole, status } = JSON.parse(e.data);
                const matched = this.store.getAllAgents().find(a => a.type === agentRole);
                if (matched) {
                    const mappedStatus = status === 'error' ? 'error' : 'active';
                    if (matched.status !== mappedStatus) {
                        this.store.updateAgent(matched.id, { status: mappedStatus });
                        if (this.visualization) this.visualization.updateAgentStatus(matched.id, mappedStatus);
                    }
                }
            } catch {
                // Ignore malformed event
            }
        });

        source.addEventListener('job-update', (e) => {
            try {
                const job = JSON.parse(e.data);
                this._renderJobProgress(job);
            } catch {
                // Ignore malformed event
            }
        });
    }

    _prependLiveActivity(entry) {
        const container = document.getElementById('activity-list');
        if (!container) return;
        const iconMap = { success: 'success', warn: 'warning', error: 'error', info: 'info', debug: 'info' };
        const symbolMap = { success: '✓', warn: '!', error: '✕', info: 'ℹ', debug: '·' };
        const type = iconMap[entry.level] || 'info';
        const item = document.createElement('div');
        item.className = 'activity-item';
        item.innerHTML = `
            <div class="activity-icon ${type}">${symbolMap[entry.level] || 'ℹ'}</div>
            <div class="activity-content">
                <div class="activity-text"><strong>${escapeHtml(entry.source)}</strong> ${escapeHtml(entry.message)}</div>
                <div class="activity-time">${escapeHtml(entry.time)}</div>
            </div>
        `;
        container.prepend(item);
        while (container.children.length > 10) {
            container.lastElementChild.remove();
        }
    }

    async _startWebsiteBuild() {
        const promptInput = document.getElementById('builder-prompt-input');
        const nameInput = document.getElementById('builder-project-name');
        const buildBtn = document.getElementById('btn-build-website');
        const statusText = document.getElementById('builder-status-text');

        const prompt = promptInput.value.trim();
        if (!prompt) {
            this._showToast('Please enter a website prompt first', 'warning');
            return;
        }
        if (!this.backendOnline) {
            this._showToast('Backend offline — run "npm start" and open http://127.0.0.1:3000', 'error');
            return;
        }

        buildBtn.disabled = true;
        statusText.textContent = 'Submitting build job...';
        try {
            const res = await fetch('/api/build', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt,
                    projectName: nameInput.value.trim()
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Build request failed');
            this._renderJobProgress(data.job);
            this._showToast(`Build started for "${data.job.projectName}"`, 'info');
        } catch (err) {
            statusText.textContent = err.message;
            this._showToast(err.message, 'error');
        } finally {
            buildBtn.disabled = false;
        }
    }

    _renderJobProgress(job) {
        if (!job) return;
        const statusText = document.getElementById('builder-status-text');
        const qaBox = document.getElementById('builder-qa-box');

        document.querySelectorAll('#builder-pipeline .builder-stage').forEach(el => {
            const stageName = el.dataset.stage;
            const state = job.stages?.[stageName] || 'pending';
            el.className = `builder-stage ${state}`;
        });

        if (job.status === 'running' || job.status === 'queued') {
            statusText.textContent = `Running stage: ${job.stage}...`;
        } else if (job.status === 'completed') {
            statusText.textContent = `Built ${job.fileCount} file(s) · ${job.provider}`;
            this._showToast(`Website "${job.projectName}" is ready!`, 'success');
            this._loadProjects();
            this._selectProject(job.projectId);
        } else if (job.status === 'completed_with_issues') {
            statusText.textContent = `Built with QA errors`;
            this._showToast(`Built "${job.projectName}" with QA issues`, 'warning');
            this._loadProjects();
            this._selectProject(job.projectId);
        } else if (job.status === 'failed') {
            statusText.textContent = `Failed: ${job.error || 'Unknown error'}`;
            this._showToast(`Build failed: ${job.error || 'Unknown error'}`, 'error');
        }

        if (job.qa) {
            qaBox.style.display = 'block';
            const cls = !job.qa.passed ? 'err' : (job.qa.issues.length > 0 ? 'warn' : 'ok');
            qaBox.className = `builder-qa-box ${cls}`;
            const issueHtml = job.qa.issues.length > 0
                ? `<br>Issues: ${job.qa.issues.map(i => escapeHtml(`${i.file}: ${i.message}`)).join(' | ')}`
                : '<br>All static checks passed.';
            qaBox.innerHTML = `<strong>Sherlock QA:</strong> ${job.qa.checks.length} passed, ${job.qa.issues.length} issue(s)${issueHtml}`;
        }
    }

    async _loadProjects() {
        const listEl = document.getElementById('builder-projects-list');
        if (!this.backendOnline || !listEl) return;
        try {
            const res = await fetch('/api/projects', { cache: 'no-store' });
            const data = await res.json();
            const projects = data.projects || [];
            if (projects.length === 0) {
                listEl.innerHTML = '<div class="builder-empty">No generated projects yet.</div>';
                return;
            }
            listEl.innerHTML = projects.map(p => `
                <button type="button" class="builder-project-item ${this.activeProjectId === p.id ? 'active' : ''}" data-project-id="${escapeHtml(p.id)}">
                    <div class="builder-project-title">${escapeHtml(p.name)}</div>
                    <div class="builder-project-meta">${escapeHtml(p.provider)} · ${escapeHtml(p.fileCount)} files</div>
                </button>
            `).join('');
            listEl.querySelectorAll('.builder-project-item').forEach(btn => {
                btn.addEventListener('click', () => this._selectProject(btn.dataset.projectId));
            });
        } catch {
            listEl.innerHTML = '<div class="builder-empty">Could not load projects.</div>';
        }
    }

    async _selectProject(projectId) {
        if (!projectId || !this.backendOnline) return;
        try {
            const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/files`, { cache: 'no-store' });
            if (!res.ok) return;
            const { meta, files } = await res.json();
            this.activeProjectId = meta.id;
            this.activeProjectFiles = files || [];

            const iframe = document.getElementById('builder-preview-iframe');
            const empty = document.getElementById('builder-empty-preview');
            const openLink = document.getElementById('builder-open-preview');
            const urlLabel = document.getElementById('builder-preview-url');

            empty.style.display = 'none';
            iframe.style.display = 'block';
            iframe.src = `${meta.previewUrl}?t=${Date.now()}`;
            openLink.href = meta.previewUrl;
            openLink.style.display = 'inline-flex';
            urlLabel.textContent = meta.previewUrl;

            this._renderProjectFiles();
            this._loadProjects();
        } catch {
            this._showToast('Failed to load generated project', 'error');
        }
    }

    _renderProjectFiles() {
        const tabsEl = document.getElementById('builder-file-tabs');
        const codeEl = document.getElementById('builder-code-content');
        if (!this.activeProjectFiles.length) {
            tabsEl.innerHTML = '';
            codeEl.textContent = 'No files in project.';
            return;
        }
        tabsEl.innerHTML = this.activeProjectFiles.map((f, idx) => `
            <button type="button" class="builder-file-tab ${idx === 0 ? 'active' : ''}" data-file-idx="${idx}">${escapeHtml(f.path)}</button>
        `).join('');
        codeEl.textContent = this.activeProjectFiles[0].content;

        tabsEl.querySelectorAll('.builder-file-tab').forEach(btn => {
            btn.addEventListener('click', () => {
                tabsEl.querySelectorAll('.builder-file-tab').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const file = this.activeProjectFiles[Number(btn.dataset.fileIdx)];
                codeEl.textContent = file ? file.content : '';
            });
        });
    }
}


// ============================================================
// 5. INITIALIZATION
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    window.app = new AppController();
});
