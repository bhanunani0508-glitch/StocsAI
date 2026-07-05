/* ============================================================
   ChartManager — Candlestick & 3-D Surface Chart Module
   Manages TradingView Lightweight Charts and Plotly.js plots.
   ============================================================ */
const ChartManager = (() => {
    'use strict';

    /* ---- private state ---- */
    let chart = null;
    let candleSeries = null;
    let volumeSeries = null;
    let predictionLineSeries = null;
    let predictionAreaSeries = null;
    let resizeObserver = null;

    /* ---- helpers ---- */
    const log = (msg, ...args) => console.log(`[ChartManager] ${msg}`, ...args);
    const warn = (msg, ...args) => console.warn(`[ChartManager] ${msg}`, ...args);
    const err = (msg, ...args) => console.error(`[ChartManager] ${msg}`, ...args);

    /* --------------------------------------------------------
       initCandlestickChart(containerId)
       -------------------------------------------------------- */
    function initCandlestickChart(containerId) {
        try {
            const container = document.getElementById(containerId);
            if (!container) { warn('Container not found:', containerId); return null; }

            if (typeof LightweightCharts === 'undefined') {
                warn('LightweightCharts library not loaded yet'); return null;
            }

            /* hide skeleton placeholder if present */
            const skeleton = container.querySelector('.skeleton-chart, .chart-skeleton');
            if (skeleton) skeleton.style.display = 'none';

            /* tear down previous instance */
            if (chart) { try { chart.remove(); } catch (_) { /* ignore */ } }

            chart = LightweightCharts.createChart(container, {
                width: container.clientWidth || 600,
                height: container.clientHeight || 420,
                autoSize: true,
                layout: {
                    background: { type: 'solid', color: 'transparent' },
                    textColor: '#a1a1aa',
                    fontFamily: 'Inter, system-ui, sans-serif',
                    fontSize: 11,
                },
                grid: {
                    vertLines: { color: 'rgba(255,255,255,0.03)' },
                    horzLines: { color: 'rgba(255,255,255,0.03)' },
                },
                crosshair: {
                    mode: LightweightCharts.CrosshairMode.Normal,
                    vertLine: {
                        color: 'rgba(0,212,255,0.4)',
                        style: LightweightCharts.LineStyle.Dashed,
                        labelBackgroundColor: '#0e0f1a',
                    },
                    horzLine: {
                        color: 'rgba(0,212,255,0.4)',
                        style: LightweightCharts.LineStyle.Dashed,
                        labelBackgroundColor: '#0e0f1a',
                    },
                },
                timeScale: {
                    borderColor: 'rgba(255,255,255,0.06)',
                    timeVisible: true,
                },
                rightPriceScale: {
                    borderColor: 'rgba(255,255,255,0.06)',
                    scaleMargins: { top: 0.1, bottom: 0.25 },
                },
                handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
                handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
            });

            /* candlestick series */
            candleSeries = chart.addCandlestickSeries({
                upColor: '#00ff88',
                downColor: '#ff3366',
                borderUpColor: '#00ff88',
                borderDownColor: '#ff3366',
                wickUpColor: '#00ff88',
                wickDownColor: '#ff3366',
            });

            /* volume histogram */
            volumeSeries = chart.addHistogramSeries({
                priceFormat: { type: 'volume' },
                priceScaleId: 'volume',
            });
            chart.priceScale('volume').applyOptions({
                scaleMargins: { top: 0.85, bottom: 0 },
            });

            /* responsive resize */
            if (resizeObserver) { try { resizeObserver.disconnect(); } catch (_) { /* */ } }
            resizeObserver = new ResizeObserver((entries) => {
                try {
                    const { width, height } = entries[0].contentRect;
                    if (chart && width > 0 && height > 0) chart.resize(width, height);
                } catch (_) { /* swallow */ }
            });
            resizeObserver.observe(container);

            log('Candlestick chart initialised');
            return chart;
        } catch (e) {
            err('initCandlestickChart failed:', e);
            return null;
        }
    }

    /* --------------------------------------------------------
       updateCandlestickData(data)
       -------------------------------------------------------- */
    function updateCandlestickData(data) {
        try {
            if (!candleSeries || !Array.isArray(data) || data.length === 0) return;

            const candles = data
                .map((d) => {
                    const rawTime = d.time || d.Time || d.date || d.Date || '';
                    // Normalize to YYYY-MM-DD (Lightweight Charts requirement)
                    const time = String(rawTime).slice(0, 10);
                    return {
                        time,
                        open:  parseFloat(d.open  ?? d.Open  ?? 0),
                        high:  parseFloat(d.high  ?? d.High  ?? 0),
                        low:   parseFloat(d.low   ?? d.Low   ?? 0),
                        close: parseFloat(d.close ?? d.Close ?? 0),
                        volume: parseFloat(d.volume ?? d.Volume ?? 0),
                    };
                })
                .filter((c) => c.time && c.time.length === 10 && !isNaN(c.open) && !isNaN(c.close) && c.close > 0)
                .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));

            if (candles.length === 0) { warn('No valid candle data after filtering'); return; }

            candleSeries.setData(candles);

            /* volume bars coloured by candle direction */
            const volumes = candles.map((c) => ({
                time: c.time,
                value: c.volume,
                color: c.close >= c.open ? 'rgba(0,255,136,0.25)' : 'rgba(255,51,102,0.25)',
            }));
            volumeSeries.setData(volumes);

            chart.timeScale().fitContent();
            log('Chart data updated –', candles.length, 'candles');
        } catch (e) {
            err('updateCandlestickData failed:', e);
        }
    }

    /* --------------------------------------------------------
       addPredictionOverlay(predictions)
       -------------------------------------------------------- */
    function addPredictionOverlay(predictions) {
        try {
            if (!chart || !Array.isArray(predictions) || predictions.length === 0) return;

            /* clear any previous overlay */
            removePredictionOverlay();

            predictionLineSeries = chart.addLineSeries({
                color: '#00d4ff',
                lineWidth: 2,
                lineStyle: LightweightCharts.LineStyle.Dashed,
                crosshairMarkerRadius: 4,
                crosshairMarkerBorderColor: '#00d4ff',
                crosshairMarkerBackgroundColor: '#0e0f1a',
                lastValueVisible: true,
                priceLineVisible: false,
            });

            const lineData = predictions
                .map((p) => ({
                    time:  p.time  || p.Time  || p.date || p.Date,
                    value: parseFloat(p.predicted ?? p.price ?? p.value ?? p.Price ?? p.Value),
                }))
                .filter((d) => d.time && !isNaN(d.value))
                .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));

            if (lineData.length === 0) { warn('No valid prediction points'); return; }

            predictionLineSeries.setData(lineData);
            chart.timeScale().fitContent();
            log('Prediction overlay added –', lineData.length, 'points');
        } catch (e) {
            err('addPredictionOverlay failed:', e);
        }
    }

    /* --------------------------------------------------------
       removePredictionOverlay()
       -------------------------------------------------------- */
    function removePredictionOverlay() {
        try {
            if (predictionLineSeries && chart) {
                try { chart.removeSeries(predictionLineSeries); } catch (_) { /* */ }
                predictionLineSeries = null;
            }
            if (predictionAreaSeries && chart) {
                try { chart.removeSeries(predictionAreaSeries); } catch (_) { /* */ }
                predictionAreaSeries = null;
            }
        } catch (e) {
            err('removePredictionOverlay failed:', e);
        }
    }

    /* --------------------------------------------------------
       generateSurfaceData(predictionData)
       -------------------------------------------------------- */
    function generateSurfaceData(predictionData) {
        try {
            const confidenceLevels = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95];
            const hasReal = Array.isArray(predictionData) && predictionData.length > 0;
            const days = hasReal ? predictionData.length : 30;

            const basePrice = hasReal
                ? parseFloat(predictionData[0].predicted ?? predictionData[0].price ?? predictionData[0].value ?? 150)
                : 150;

            const trend = hasReal ? 0.002 : 0.003;

            const xData = Array.from({ length: days }, (_, i) => i + 1);
            const yData = confidenceLevels;
            const zData = [];

            for (let ci = 0; ci < confidenceLevels.length; ci++) {
                const row = [];
                const conf = confidenceLevels[ci];
                const spread = (100 - conf) / 100;

                for (let di = 0; di < days; di++) {
                    const dayPrice = hasReal
                        ? parseFloat(predictionData[di].predicted ?? predictionData[di].price ?? predictionData[di].value ?? basePrice)
                        : basePrice * (1 + trend * di);

                    const noise = (Math.random() - 0.5) * 2 * spread * dayPrice * 0.15;
                    const confShift = (conf - 50) / 500 * dayPrice;
                    row.push(parseFloat((dayPrice + noise + confShift).toFixed(2)));
                }
                zData.push(row);
            }

            return { x: xData, y: yData, z: zData };
        } catch (e) {
            err('generateSurfaceData failed:', e);
            return { x: [1], y: [50], z: [[100]] };
        }
    }

    /* --------------------------------------------------------
       init3DSurfacePlot(containerId, predictionData)
       -------------------------------------------------------- */
    function init3DSurfacePlot(containerId, predictionData) {
        try {
            const container = document.getElementById(containerId);
            if (!container) { warn('3-D container not found:', containerId); return; }

            if (typeof Plotly === 'undefined') {
                warn('Plotly library not loaded yet'); return;
            }

            /* hide empty-state placeholder */
            const empty = container.querySelector('.empty-state, .no-data');
            if (empty) empty.style.display = 'none';

            const surface = generateSurfaceData(predictionData);

            const trace = {
                type: 'surface',
                x: surface.x,
                y: surface.y,
                z: surface.z,
                colorscale: [
                    [0,    '#0a0a2e'],
                    [0.25, '#00d4ff'],
                    [0.5,  '#7c3aed'],
                    [0.75, '#ff3366'],
                    [1,    '#00ff88'],
                ],
                contours: {
                    z: { show: true, usecolormap: true, highlightcolor: '#ffffff', project: { z: false } },
                },
                opacity: 0.92,
                showscale: true,
                colorbar: {
                    tickfont: { color: '#a1a1aa', family: 'Inter, sans-serif', size: 10 },
                    titlefont: { color: '#a1a1aa', family: 'Inter, sans-serif', size: 11 },
                },
            };

            const axisStyle = {
                gridcolor: 'rgba(255,255,255,0.06)',
                zerolinecolor: 'rgba(255,255,255,0.06)',
                showbackground: true,
                backgroundcolor: 'rgba(10,10,30,0.4)',
                tickfont: { color: '#a1a1aa', family: 'Inter, sans-serif', size: 10 },
                titlefont: { color: '#d4d4d8', family: 'Inter, sans-serif', size: 12 },
            };

            const layout = {
                paper_bgcolor: 'transparent',
                plot_bgcolor: 'transparent',
                margin: { l: 10, r: 10, t: 30, b: 10 },
                scene: {
                    xaxis: { ...axisStyle, title: 'Prediction Day' },
                    yaxis: { ...axisStyle, title: 'Confidence %' },
                    zaxis: { ...axisStyle, title: 'Price ($)' },
                    camera: { eye: { x: 1.6, y: -1.8, z: 0.9 } },
                },
                font: { family: 'Inter, sans-serif', color: '#a1a1aa' },
            };

            const config = {
                responsive: true,
                displayModeBar: true,
                modeBarButtonsToRemove: ['toImage', 'sendDataToCloud', 'lasso2d', 'select2d'],
                displaylogo: false,
            };

            Plotly.newPlot(container, [trace], layout, config);
            log('3-D surface plot initialised');
        } catch (e) {
            err('init3DSurfacePlot failed:', e);
        }
    }

    /* --------------------------------------------------------
       update3DSurface(containerId, data)
       -------------------------------------------------------- */
    function update3DSurface(containerId, data) {
        try {
            const container = document.getElementById(containerId);
            if (!container || typeof Plotly === 'undefined') {
                console.warn('[Charts] update3DSurface: container or Plotly missing');
                return;
            }

            // Hide the empty state placeholder
            const emptyEl = document.getElementById('surface-empty');
            if (emptyEl) emptyEl.style.display = 'none';

            // Generate surface data
            const surface = generateSurfaceData(data);

            const trace = {
                type: 'surface',
                x: surface.x,
                y: surface.y,
                z: surface.z,
                colorscale: [
                    [0,    '#0a0a2e'],
                    [0.25, '#00d4ff'],
                    [0.5,  '#7c3aed'],
                    [0.75, '#ff3366'],
                    [1,    '#00ff88'],
                ],
                contours: {
                    z: { show: true, usecolormap: true, highlightcolor: '#ffffff', project: { z: false } },
                },
                opacity: 0.92,
                showscale: true,
                colorbar: {
                    tickfont: { color: '#a1a1aa', family: 'Inter, sans-serif', size: 10 },
                    titlefont: { color: '#a1a1aa', family: 'Inter, sans-serif', size: 11 },
                },
            };

            const axisStyle = {
                gridcolor: 'rgba(255,255,255,0.06)',
                zerolinecolor: 'rgba(255,255,255,0.06)',
                showbackground: true,
                backgroundcolor: 'rgba(10,10,30,0.4)',
                tickfont: { color: '#a1a1aa', family: 'Inter, sans-serif', size: 10 },
                titlefont: { color: '#d4d4d8', family: 'Inter, sans-serif', size: 12 },
            };

            const layout = {
                paper_bgcolor: 'transparent',
                plot_bgcolor: 'transparent',
                margin: { l: 10, r: 10, t: 30, b: 10 },
                scene: {
                    xaxis: { ...axisStyle, title: 'Prediction Day' },
                    yaxis: { ...axisStyle, title: 'Confidence %' },
                    zaxis: { ...axisStyle, title: 'Price ($)' },
                    camera: { eye: { x: 1.6, y: -1.8, z: 0.9 } },
                },
                font: { family: 'Inter, sans-serif', color: '#a1a1aa' },
            };

            const config = {
                responsive: true,
                displayModeBar: true,
                modeBarButtonsToRemove: ['toImage', 'sendDataToCloud', 'lasso2d', 'select2d'],
                displaylogo: false,
            };

            Plotly.newPlot(container, [trace], layout, config);
            log('3-D surface plot created');
        } catch (e) {
            err('update3DSurface failed:', e);
        }
    }

    /* --------------------------------------------------------
       getChart()
       -------------------------------------------------------- */
    function getChart() {
        return chart;
    }

    /* ---- public API ---- */
    return {
        initCandlestickChart,
        updateCandlestickData,
        addPredictionOverlay,
        removePredictionOverlay,
        init3DSurfacePlot,
        update3DSurface,
        getChart,
    };
})();
