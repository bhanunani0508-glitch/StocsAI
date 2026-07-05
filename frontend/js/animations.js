/* ============================================================
   Animations.js – Premium Dashboard Animation Utilities
   Provides all micro-interactions, transitions, and visual
   effects used across the trading dashboard UI.
   ============================================================ */

const Animations = (() => {
    'use strict';

    /* ---------- helpers ---------- */

    function easeOutExpo(t) {
        return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
    }

    function formatWithCommas(n, decimals = 2) {
        const parts = n.toFixed(decimals).split('.');
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return parts.join('.');
    }

    /* ---------- 1. animateCounter ---------- */

    function animateCounter(element, target, opts = {}) {
        if (!element) return;
        const {
            duration = 2000,
            prefix = '',
            suffix = '',
            decimals = 2,
            useCommas = true,
        } = opts;

        const start = parseFloat(element.dataset.current) || 0;
        const range = target - start;
        let startTime = null;

        function step(ts) {
            if (!startTime) startTime = ts;
            const elapsed = ts - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const eased = easeOutExpo(progress);
            const current = start + range * eased;

            element.dataset.current = current;
            const display = useCommas
                ? formatWithCommas(current, decimals)
                : current.toFixed(decimals);
            element.textContent = `${prefix}${display}${suffix}`;

            if (progress < 1) requestAnimationFrame(step);
        }

        requestAnimationFrame(step);
    }

    /* ---------- 2. formatVolume ---------- */

    function formatVolume(num) {
        if (num == null || isNaN(num)) return '0';
        const abs = Math.abs(num);
        const sign = num < 0 ? '-' : '';
        if (abs >= 1e9) return sign + (abs / 1e9).toFixed(2) + 'B';
        if (abs >= 1e6) return sign + (abs / 1e6).toFixed(2) + 'M';
        if (abs >= 1e3) return sign + (abs / 1e3).toFixed(2) + 'K';
        return sign + abs.toFixed(2);
    }

    /* ---------- 3. staggeredEntrance ---------- */

    function staggeredEntrance(selector, baseDelay = 80) {
        if (!selector) return;
        const els = document.querySelectorAll(selector);
        els.forEach((el, i) => {
            el.style.opacity = '0';
            el.style.transform = 'translateY(20px)';
            el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
            setTimeout(() => {
                el.style.opacity = '1';
                el.style.transform = 'translateY(0)';
            }, i * baseDelay + 50);
        });
    }

    /* ---------- 4. pulseElement ---------- */

    function pulseElement(element, color = 'rgba(0,212,255,0.45)') {
        if (!element) return;
        const origTransition = element.style.transition;
        const origBoxShadow = element.style.boxShadow;
        const origTransform = element.style.transform;

        element.style.transition = 'box-shadow 0.3s ease, transform 0.3s ease';
        element.style.boxShadow = `0 0 18px 4px ${color}`;
        element.style.transform = 'scale(1.02)';

        setTimeout(() => {
            element.style.boxShadow = origBoxShadow;
            element.style.transform = origTransform;
            setTimeout(() => {
                element.style.transition = origTransition;
            }, 300);
        }, 600);
    }

    /* ---------- 5. showSkeletonLoader / hideSkeletonLoader ---------- */

    function showSkeletonLoader(container) {
        if (!container) return;
        // Avoid duplicates
        if (container.querySelector('.skeleton-overlay')) return;

        const overlay = document.createElement('div');
        overlay.className = 'skeleton-overlay';
        Object.assign(overlay.style, {
            position: 'absolute',
            inset: '0',
            background: 'rgba(15, 15, 30, 0.85)',
            backdropFilter: 'blur(4px)',
            borderRadius: 'inherit',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            padding: '20px',
            zIndex: '10',
            overflow: 'hidden',
        });

        for (let i = 0; i < 4; i++) {
            const line = document.createElement('div');
            const width = 40 + Math.random() * 55; // 40-95 %
            Object.assign(line.style, {
                height: '14px',
                width: `${width}%`,
                borderRadius: '6px',
                background:
                    'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.10) 50%, rgba(255,255,255,0.04) 75%)',
                backgroundSize: '200% 100%',
                animation: 'shimmerSlide 1.4s ease-in-out infinite',
            });
            overlay.appendChild(line);
        }
        container.style.position = 'relative';
        container.appendChild(overlay);
    }

    function hideSkeletonLoader(container) {
        if (!container) return;
        const overlay = container.querySelector('.skeleton-overlay');
        if (!overlay) return;
        overlay.style.transition = 'opacity 0.35s ease';
        overlay.style.opacity = '0';
        setTimeout(() => overlay.remove(), 350);
    }

    /* ---------- 6. animateDirectionArrow ---------- */

    function animateDirectionArrow(element, direction) {
        if (!element) return;
        element.classList.remove('arrow-up', 'arrow-down', 'arrow-bounce');
        // Force reflow so re-adding classes restarts animation
        void element.offsetWidth;

        const isUp = direction === 'up';
        element.classList.add(isUp ? 'arrow-up' : 'arrow-down');
        element.textContent = isUp ? '▲' : '▼';
        element.style.color = isUp ? '#00e676' : '#ff1744';

        // Pop-in scale with spring feel
        element.style.transition = 'transform 0.5s cubic-bezier(0.34,1.56,0.64,1)';
        element.style.transform = 'scale(0)';
        requestAnimationFrame(() => {
            element.style.transform = 'scale(1)';
        });

        // Bounce after pop-in
        setTimeout(() => {
            element.classList.add('arrow-bounce');
        }, 500);
    }

    /* ---------- 7. animateStatBar ---------- */

    function animateStatBar(barElement, percentage, delay = 0) {
        if (!barElement) return;
        const fill = barElement.querySelector('.stat-bar-fill');
        if (!fill) return;
        fill.style.width = '0%';
        fill.style.transition = 'width 1s cubic-bezier(0.22, 1, 0.36, 1)';
        setTimeout(() => {
            fill.style.width = `${Math.min(Math.max(percentage, 0), 100)}%`;
        }, delay);
    }

    /* ---------- 8. showToast ---------- */

    const TOAST_ICONS = {
        success:
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00e676" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
        error:
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ff1744" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        info:
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00b0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
        warning:
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffab00" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    };

    const TOAST_COLORS = {
        success: 'rgba(0,230,118,0.12)',
        error: 'rgba(255,23,68,0.12)',
        info: 'rgba(0,176,255,0.12)',
        warning: 'rgba(255,171,0,0.12)',
    };

    function showToast(message, type = 'info', duration = 4000) {
        let container = document.getElementById('toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toast-container';
            Object.assign(container.style, {
                position: 'fixed',
                top: '24px',
                right: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                zIndex: '99999',
                pointerEvents: 'none',
            });
            document.body.appendChild(container);
        }

        const toast = document.createElement('div');
        Object.assign(toast.style, {
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 20px',
            borderRadius: '10px',
            background: TOAST_COLORS[type] || TOAST_COLORS.info,
            backdropFilter: 'blur(14px)',
            border: '1px solid rgba(255,255,255,0.08)',
            color: '#e0e0e0',
            fontSize: '13px',
            fontFamily: 'Inter, sans-serif',
            pointerEvents: 'auto',
            opacity: '0',
            transform: 'translateX(30px)',
            transition: 'opacity 0.35s ease, transform 0.35s ease',
            boxShadow: '0 8px 32px rgba(0,0,0,0.35)',
            maxWidth: '360px',
        });

        toast.innerHTML = `<span style="flex-shrink:0">${TOAST_ICONS[type] || TOAST_ICONS.info}</span>
                            <span>${message}</span>`;
        container.appendChild(toast);

        // Animate in
        requestAnimationFrame(() => {
            toast.style.opacity = '1';
            toast.style.transform = 'translateX(0)';
        });

        // Animate out & remove
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(30px)';
            setTimeout(() => toast.remove(), 350);
        }, duration);
    }

    /* ---------- 9. hideLoadingScreen ---------- */

    function hideLoadingScreen(delay = 800) {
        const screen = document.getElementById('loading-screen');
        if (!screen) return;

        setTimeout(() => {
            screen.classList.add('loaded');
        }, delay);

        // CRITICAL SAFETY NET – guarantees the screen disappears
        setTimeout(() => {
            if (screen && screen.style.display !== 'none') {
                screen.style.opacity = '0';
                screen.style.pointerEvents = 'none';
                screen.style.display = 'none';
            }
        }, delay + 2000);
    }

    /* ---------- 10. addShimmer / removeShimmer ---------- */

    function addShimmer(element) {
        if (!element) return;
        element.classList.add('shimmer-active');
        element.style.backgroundImage =
            'linear-gradient(90deg, transparent 25%, rgba(255,255,255,0.06) 50%, transparent 75%)';
        element.style.backgroundSize = '200% 100%';
        element.style.animation = 'shimmerSlide 1.6s ease-in-out infinite';
    }

    function removeShimmer(element) {
        if (!element) return;
        element.classList.remove('shimmer-active');
        element.style.backgroundImage = '';
        element.style.backgroundSize = '';
        element.style.animation = '';
    }

    /* ---------- 11. tiltCard (disabled) ---------- */
    function tiltCard() { /* disabled */ }

    /* ---------- 12. initAllTiltCards (disabled) ---------- */
    function initAllTiltCards() { /* disabled */ }

    /* ---------- inject keyframes ---------- */

    (function injectKeyframes() {
        if (document.getElementById('anim-util-keyframes')) return;
        const style = document.createElement('style');
        style.id = 'anim-util-keyframes';
        style.textContent = `
            @keyframes shimmerSlide {
                0%   { background-position: 200% 0; }
                100% { background-position: -200% 0; }
            }
            @keyframes arrowBounce {
                0%, 100% { transform: translateY(0) scale(1); }
                40%      { transform: translateY(-6px) scale(1.12); }
                60%      { transform: translateY(2px) scale(0.97); }
            }
            .arrow-bounce { animation: arrowBounce 0.7s ease forwards; }
        `;
        document.head.appendChild(style);
    })();

    /* ---------- public API ---------- */

    return {
        animateCounter,
        formatVolume,
        staggeredEntrance,
        pulseElement,
        showSkeletonLoader,
        hideSkeletonLoader,
        animateDirectionArrow,
        animateStatBar,
        showToast,
        hideLoadingScreen,
        addShimmer,
        removeShimmer,
        tiltCard,
        initAllTiltCards,
    };
})();
