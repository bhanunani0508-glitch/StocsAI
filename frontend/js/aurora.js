/**
 * AuroraBackground – Canvas 2D animated nebula / aurora effect
 * Zero dependencies. Targets 60 fps on mid-range hardware.
 */
const AuroraBackground = (() => {
    'use strict';

    /* ── state ─────────────────────────────────────────────── */
    let canvas, ctx;
    let animationId = null;
    let orbs = [];
    let particles = [];
    let mouse = { x: 0, y: 0 };
    let width = 0, height = 0;
    let dpr = 1;
    let resizeTimer = null;
    let time = 0;

    /* ── config ────────────────────────────────────────────── */
    const CONFIG = {
        ORB_COUNT: 6,
        COLORS: [
            { r: 0,   g: 212, b: 255, a: 0.15 },  // cyan
            { r: 124, g: 58,  b: 237, a: 0.12 },  // purple
            { r: 0,   g: 255, b: 136, a: 0.08 },  // green
            { r: 255, g: 51,  b: 102, a: 0.06 },  // red
            { r: 0,   g: 100, b: 255, a: 0.10 },  // blue
            { r: 180, g: 0,   b: 255, a: 0.09 },  // violet
        ],
        BASE_RADIUS: 250,
        SPEED: 0.0003,
        MOUSE_INFLUENCE: 0.02,
        PARTICLE_COUNT: 50,
        TRAIL_ALPHA: 0.92,        // higher = longer trails
        BG_COLOR: '6, 6, 10',     // #06060a as rgb components
    };

    /* ── helpers ───────────────────────────────────────────── */
    const rand  = (lo, hi) => lo + Math.random() * (hi - lo);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    /* ── orb factory ──────────────────────────────────────── */
    function createOrb(index) {
        const color = CONFIG.COLORS[index % CONFIG.COLORS.length];
        return {
            x: rand(0, width),
            y: rand(0, height),
            radius: CONFIG.BASE_RADIUS * rand(0.8, 1.5),
            color,
            phase: rand(0, Math.PI * 2),
            speedX: rand(-0.4, 0.4),
            speedY: rand(-0.4, 0.4),
            freqX: rand(0.6, 1.4),
            freqY: rand(0.6, 1.4),
        };
    }

    /* ── particle factory ─────────────────────────────────── */
    function createParticle() {
        return {
            x: rand(0, width),
            y: rand(0, height),
            size: rand(0.8, 2),
            opacity: rand(0.08, 0.28),
            speedX: rand(-0.15, 0.15),
            speedY: rand(-0.15, 0.15),
            flicker: rand(0, Math.PI * 2),
        };
    }

    /* ── sizing ────────────────────────────────────────────── */
    function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        width  = window.innerWidth;
        height = window.innerHeight;
        canvas.width  = width  * dpr;
        canvas.height = height * dpr;
        canvas.style.width  = width  + 'px';
        canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function onResize() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(resize, 120);
    }

    /* ── mouse ─────────────────────────────────────────────── */
    function onMouseMove(e) {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
    }

    /* ── visibility ────────────────────────────────────────── */
    function onVisibility() {
        if (document.hidden) {
            cancelAnimationFrame(animationId);
            animationId = null;
        } else if (!animationId) {
            animationId = requestAnimationFrame(loop);
        }
    }

    /* ── update helpers ────────────────────────────────────── */
    function updateOrb(orb, dt) {
        const t = time * CONFIG.SPEED;

        // sinusoidal drift
        orb.x += Math.sin(t * orb.freqX + orb.phase) * orb.speedX;
        orb.y += Math.cos(t * orb.freqY + orb.phase) * orb.speedY;

        // subtle mouse influence
        const dx = mouse.x - orb.x;
        const dy = mouse.y - orb.y;
        orb.x += dx * CONFIG.MOUSE_INFLUENCE * 0.01;
        orb.y += dy * CONFIG.MOUSE_INFLUENCE * 0.01;

        // soft boundary bounce (push back gently)
        const margin = orb.radius * 0.3;
        if (orb.x < -margin)          orb.x += (-margin - orb.x) * 0.02;
        if (orb.x > width  + margin)  orb.x -= (orb.x - width  - margin) * 0.02;
        if (orb.y < -margin)          orb.y += (-margin - orb.y) * 0.02;
        if (orb.y > height + margin)  orb.y -= (orb.y - height - margin) * 0.02;
    }

    function drawOrb(orb) {
        const { r, g, b, a } = orb.color;
        const grad = ctx.createRadialGradient(
            orb.x, orb.y, 0,
            orb.x, orb.y, orb.radius
        );
        grad.addColorStop(0,   `rgba(${r},${g},${b},${a})`);
        grad.addColorStop(0.4, `rgba(${r},${g},${b},${a * 0.5})`);
        grad.addColorStop(1,   `rgba(${r},${g},${b},0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
        ctx.fill();
    }

    function updateParticle(p) {
        p.x += p.speedX;
        p.y += p.speedY;
        p.flicker += 0.02;

        // wrap around edges
        if (p.x < 0) p.x = width;
        if (p.x > width) p.x = 0;
        if (p.y < 0) p.y = height;
        if (p.y > height) p.y = 0;
    }

    function drawParticle(p) {
        const flick = 0.5 + 0.5 * Math.sin(p.flicker);
        const alpha = p.opacity * flick;
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
    }

    /* ── constellation grid (very subtle) ─────────────────── */
    function drawGrid() {
        const spacing = 80;
        const dotSize = 0.6;
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        for (let gx = spacing; gx < width; gx += spacing) {
            for (let gy = spacing; gy < height; gy += spacing) {
                ctx.beginPath();
                ctx.arc(gx, gy, dotSize, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    /* ── main loop ─────────────────────────────────────────── */
    function loop(ts) {
        animationId = requestAnimationFrame(loop);
        time = ts || 0;

        // dark fill with slight transparency → trail effect
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgba(${CONFIG.BG_COLOR},${CONFIG.TRAIL_ALPHA})`;
        ctx.fillRect(0, 0, width, height);

        // constellation grid
        drawGrid();

        // orbs – additive blending for light mixing
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < orbs.length; i++) {
            updateOrb(orbs[i], ts);
            drawOrb(orbs[i]);
        }

        // particles – on top, normal blending
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < particles.length; i++) {
            updateParticle(particles[i]);
            drawParticle(particles[i]);
        }
    }

    /* ── public: init ──────────────────────────────────────── */
    function init() {
        canvas = document.getElementById('aurora-canvas');
        if (!canvas) {
            console.warn('[Aurora] No #aurora-canvas found – skipping.');
            return;
        }
        ctx = canvas.getContext('2d');
        if (!ctx) {
            console.warn('[Aurora] Cannot get 2D context – skipping.');
            return;
        }

        resize();

        // populate orbs
        orbs = [];
        for (let i = 0; i < CONFIG.ORB_COUNT; i++) {
            orbs.push(createOrb(i));
        }

        // populate particles
        particles = [];
        for (let i = 0; i < CONFIG.PARTICLE_COUNT; i++) {
            particles.push(createParticle());
        }

        // initial full clear
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgb(${CONFIG.BG_COLOR})`;
        ctx.fillRect(0, 0, width, height);

        // events
        window.addEventListener('resize', onResize);
        window.addEventListener('mousemove', onMouseMove, { passive: true });
        document.addEventListener('visibilitychange', onVisibility);

        // start
        animationId = requestAnimationFrame(loop);
        console.log('[Aurora] Initialised – Canvas 2D nebula running.');
    }

    /* ── public: destroy ───────────────────────────────────── */
    function destroy() {
        if (animationId) {
            cancelAnimationFrame(animationId);
            animationId = null;
        }
        window.removeEventListener('resize', onResize);
        window.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('visibilitychange', onVisibility);
        clearTimeout(resizeTimer);
        orbs = [];
        particles = [];
        console.log('[Aurora] Destroyed.');
    }

    /* ── expose ─────────────────────────────────────────────── */
    return { init, destroy };
})();
