/* ═══════════════════════════════════════════════════════════════
   StockAI Pro — Three.js Particle Constellation Background
   Interactive 3D particle system with mouse parallax & network lines
   ═══════════════════════════════════════════════════════════════ */

const ParticleBackground = (() => {
    'use strict';

    // ── Config ──
    const CONFIG = {
        PARTICLE_COUNT: 200,
        MAX_LINE_DIST: 150,
        MOUSE_INFLUENCE: 0.00015,
        FLOAT_SPEED: 0.0004,
        FLOAT_AMPLITUDE: 0.8,
        CAMERA_Z: 400,
        FIELD_SIZE: 600,
        PARTICLE_SIZE: 2.5,
        LINE_OPACITY: 0.12,
        COLOR_CYAN: new THREE.Color(0x00d4ff),
        COLOR_PURPLE: new THREE.Color(0x7c3aed),
    };

    let scene, camera, renderer, canvas;
    let particles, particlePositions, particleVelocities;
    let linesMesh, linesGeometry;
    let mouse = { x: 0, y: 0, targetX: 0, targetY: 0 };
    let animationId;
    let clock;

    // ── Initialize ──
    function init() {
        canvas = document.getElementById('three-canvas');
        if (!canvas) return;

        clock = new THREE.Clock();

        // Scene
        scene = new THREE.Scene();

        // Camera
        camera = new THREE.PerspectiveCamera(
            60,
            window.innerWidth / window.innerHeight,
            1,
            1000
        );
        camera.position.z = CONFIG.CAMERA_Z;

        // Renderer
        renderer = new THREE.WebGLRenderer({
            canvas,
            alpha: true,
            antialias: true,
            powerPreference: 'high-performance',
        });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setClearColor(0x000000, 0);

        createParticles();
        createLines();
        addEventListeners();
        animate();
    }

    // ── Create Particles ──
    function createParticles() {
        const count = CONFIG.PARTICLE_COUNT;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const sizes = new Float32Array(count);

        particlePositions = [];
        particleVelocities = [];

        for (let i = 0; i < count; i++) {
            const x = (Math.random() - 0.5) * CONFIG.FIELD_SIZE;
            const y = (Math.random() - 0.5) * CONFIG.FIELD_SIZE;
            const z = (Math.random() - 0.5) * CONFIG.FIELD_SIZE * 0.5;

            positions[i * 3]     = x;
            positions[i * 3 + 1] = y;
            positions[i * 3 + 2] = z;

            particlePositions.push({ x, y, z, origX: x, origY: y, origZ: z });
            particleVelocities.push({
                vx: (Math.random() - 0.5) * 0.15,
                vy: (Math.random() - 0.5) * 0.15,
                vz: (Math.random() - 0.5) * 0.05,
                phase: Math.random() * Math.PI * 2,
            });

            // Gradient color: cyan → purple based on position
            const t = Math.random();
            const color = CONFIG.COLOR_CYAN.clone().lerp(CONFIG.COLOR_PURPLE, t);
            colors[i * 3]     = color.r;
            colors[i * 3 + 1] = color.g;
            colors[i * 3 + 2] = color.b;

            sizes[i] = CONFIG.PARTICLE_SIZE * (0.5 + Math.random() * 1.0);
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

        const material = new THREE.PointsMaterial({
            size: CONFIG.PARTICLE_SIZE,
            vertexColors: true,
            transparent: true,
            opacity: 0.7,
            sizeAttenuation: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });

        particles = new THREE.Points(geometry, material);
        scene.add(particles);
    }

    // ── Create Lines (constellation connections) ──
    function createLines() {
        const maxLines = CONFIG.PARTICLE_COUNT * 10;
        linesGeometry = new THREE.BufferGeometry();
        const positions = new Float32Array(maxLines * 6); // 2 points per line × 3 coords
        const colors = new Float32Array(maxLines * 6);

        linesGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        linesGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        linesGeometry.setDrawRange(0, 0);

        const material = new THREE.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: CONFIG.LINE_OPACITY,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });

        linesMesh = new THREE.LineSegments(linesGeometry, material);
        scene.add(linesMesh);
    }

    // ── Update Lines ──
    function updateLines() {
        const positions = particles.geometry.attributes.position.array;
        const linePositions = linesGeometry.attributes.position.array;
        const lineColors = linesGeometry.attributes.color.array;
        const count = CONFIG.PARTICLE_COUNT;
        const maxDist = CONFIG.MAX_LINE_DIST;
        const maxDistSq = maxDist * maxDist;
        let lineIndex = 0;
        const maxLines = CONFIG.PARTICLE_COUNT * 10;

        for (let i = 0; i < count; i++) {
            const ix = positions[i * 3];
            const iy = positions[i * 3 + 1];
            const iz = positions[i * 3 + 2];

            for (let j = i + 1; j < count; j++) {
                if (lineIndex >= maxLines) break;

                const jx = positions[j * 3];
                const jy = positions[j * 3 + 1];
                const jz = positions[j * 3 + 2];

                const dx = ix - jx;
                const dy = iy - jy;
                const dz = iz - jz;
                const distSq = dx * dx + dy * dy + dz * dz;

                if (distSq < maxDistSq) {
                    const alpha = 1 - Math.sqrt(distSq) / maxDist;
                    const idx = lineIndex * 6;

                    linePositions[idx]     = ix;
                    linePositions[idx + 1] = iy;
                    linePositions[idx + 2] = iz;
                    linePositions[idx + 3] = jx;
                    linePositions[idx + 4] = jy;
                    linePositions[idx + 5] = jz;

                    // Fade lines cyan-ish
                    const r = 0 * alpha;
                    const g = 0.83 * alpha;
                    const b = 1.0 * alpha;
                    lineColors[idx]     = r;
                    lineColors[idx + 1] = g;
                    lineColors[idx + 2] = b;
                    lineColors[idx + 3] = r;
                    lineColors[idx + 4] = g;
                    lineColors[idx + 5] = b;

                    lineIndex++;
                }
            }
            if (lineIndex >= maxLines) break;
        }

        linesGeometry.setDrawRange(0, lineIndex * 2);
        linesGeometry.attributes.position.needsUpdate = true;
        linesGeometry.attributes.color.needsUpdate = true;
    }

    // ── Animate ──
    function animate() {
        animationId = requestAnimationFrame(animate);

        const elapsed = clock.getElapsedTime();
        const positions = particles.geometry.attributes.position.array;
        const count = CONFIG.PARTICLE_COUNT;

        // Smooth mouse tracking
        mouse.x += (mouse.targetX - mouse.x) * 0.05;
        mouse.y += (mouse.targetY - mouse.y) * 0.05;

        // Update particle positions
        for (let i = 0; i < count; i++) {
            const p = particlePositions[i];
            const v = particleVelocities[i];

            // Sine wave floating motion
            const floatY = Math.sin(elapsed * CONFIG.FLOAT_SPEED * 1000 + v.phase) * CONFIG.FLOAT_AMPLITUDE;
            const floatX = Math.cos(elapsed * CONFIG.FLOAT_SPEED * 700 + v.phase * 1.3) * CONFIG.FLOAT_AMPLITUDE * 0.5;

            // Drift
            p.x += v.vx;
            p.y += v.vy;
            p.z += v.vz;

            // Boundary wrapping
            const half = CONFIG.FIELD_SIZE / 2;
            if (p.x > half)  p.x = -half;
            if (p.x < -half) p.x = half;
            if (p.y > half)  p.y = -half;
            if (p.y < -half) p.y = half;
            if (p.z > half * 0.3)  p.z = -half * 0.3;
            if (p.z < -half * 0.3) p.z = half * 0.3;

            // Mouse parallax influence
            const mouseOffsetX = mouse.x * CONFIG.MOUSE_INFLUENCE * (p.z + 200) * 300;
            const mouseOffsetY = mouse.y * CONFIG.MOUSE_INFLUENCE * (p.z + 200) * 300;

            positions[i * 3]     = p.x + floatX + mouseOffsetX;
            positions[i * 3 + 1] = p.y + floatY + mouseOffsetY;
            positions[i * 3 + 2] = p.z;
        }

        particles.geometry.attributes.position.needsUpdate = true;

        // Update constellation lines
        updateLines();

        // Subtle camera rotation
        camera.position.x = Math.sin(elapsed * 0.1) * 5;
        camera.position.y = Math.cos(elapsed * 0.08) * 3;
        camera.lookAt(scene.position);

        renderer.render(scene, camera);
    }

    // ── Events ──
    function addEventListeners() {
        window.addEventListener('mousemove', onMouseMove, { passive: true });
        window.addEventListener('resize', onResize, { passive: true });
        document.addEventListener('visibilitychange', onVisibilityChange);
    }

    function onMouseMove(e) {
        mouse.targetX = (e.clientX - window.innerWidth / 2);
        mouse.targetY = -(e.clientY - window.innerHeight / 2);
    }

    function onResize() {
        if (!camera || !renderer) return;
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }

    function onVisibilityChange() {
        if (document.hidden) {
            cancelAnimationFrame(animationId);
        } else {
            clock.getDelta(); // Reset delta to avoid jumps
            animate();
        }
    }

    // ── Cleanup ──
    function destroy() {
        cancelAnimationFrame(animationId);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('resize', onResize);
        if (renderer) renderer.dispose();
    }

    return { init, destroy };
})();
