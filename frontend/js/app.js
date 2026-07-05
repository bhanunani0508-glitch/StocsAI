/* ═══════════════════════════════════════════════════════════════════════
   StockAI Pro — Main Application Controller  (app.js)
   Orchestrates dashboard init, API calls, state, and all sub-modules.
   ═══════════════════════════════════════════════════════════════════════ */

const App = (() => {
    'use strict';

    // ─────────────────────────────────────────────
    //  APPLICATION STATE
    // ─────────────────────────────────────────────
    const state = {
        currentTicker: 'AAPL',
        stockData: null,
        predictions: null,
        isLoading: false,
        isPredicting: false,
    };

    // ─────────────────────────────────────────────
    //  DOM CACHE
    // ─────────────────────────────────────────────
    const dom = {};

    function cacheDom() {
        // Header
        dom.headerTicker       = document.getElementById('header-ticker');
        dom.chartSubtitle      = document.getElementById('chart-subtitle');
        dom.tickerInput        = document.getElementById('ticker-input');
        dom.searchSuggestions  = document.getElementById('search-suggestions');

        // Status
        dom.modelStatus        = document.getElementById('model-status');
        dom.marketStatus       = document.getElementById('market-status');

        // Metrics
        dom.metricPrice        = document.getElementById('metric-price');
        dom.metricChange       = document.getElementById('metric-change');
        dom.metricChangeValue  = document.getElementById('metric-change-value');
        dom.metricVolume       = document.getElementById('metric-volume');
        dom.metricHigh         = document.getElementById('metric-high');
        dom.metricLow          = document.getElementById('metric-low');
        dom.metricOpen         = document.getElementById('metric-open');
        dom.metricPrevClose    = document.getElementById('metric-prev-close');

        // Prediction controls
        dom.predictBtn         = document.getElementById('predict-btn');
        dom.daysSlider         = document.getElementById('days-slider');
        dom.daysValue          = document.getElementById('days-value');
        dom.epochsInput        = document.getElementById('epochs-input');
        dom.modelSelect        = document.getElementById('model-select');

        // Training progress
        dom.trainingProgress   = document.getElementById('training-progress');
        dom.progressFill       = document.getElementById('progress-fill');
        dom.progressPct        = document.getElementById('progress-pct');

        // Results
        dom.resultsBody        = document.getElementById('results-body');
        dom.resultsEmpty       = document.getElementById('results-empty');
        dom.resultsContent     = document.getElementById('results-content');
        dom.resultPrice        = document.getElementById('result-price');
        dom.directionArrow     = document.getElementById('direction-arrow');
        dom.resultChange       = document.getElementById('result-change');
        dom.confidenceBar      = document.getElementById('confidence-bar');
        dom.confidenceValue    = document.getElementById('confidence-value');
        dom.accuracyBar        = document.getElementById('accuracy-bar');
        dom.accuracyValue      = document.getElementById('accuracy-value');
        dom.priceRange         = document.getElementById('price-range');
        dom.resultHorizon      = document.getElementById('result-horizon');

        // Indicators
        dom.rsiValue           = document.getElementById('ind-rsi-value');
        dom.rsiNeedle          = document.getElementById('rsi-needle');
        dom.rsiSignal          = document.getElementById('rsi-signal');
        dom.macdValue          = document.getElementById('ind-macd-value');
        dom.macdHistogram      = document.getElementById('macd-histogram');
        dom.macdSignalVal      = document.getElementById('macd-signal-val');
        dom.macdSignal         = document.getElementById('macd-signal');
        dom.sma20              = document.getElementById('ind-sma20');
        dom.sma50              = document.getElementById('ind-sma50');
        dom.ema20              = document.getElementById('ind-ema20');
        dom.sma20Signal        = document.getElementById('sma20-signal');
        dom.sma50Signal        = document.getElementById('sma50-signal');
        dom.ema20Signal        = document.getElementById('ema20-signal');
        dom.bbUpper            = document.getElementById('ind-bb-upper');
        dom.bbMiddle           = document.getElementById('ind-bb-middle');
        dom.bbLower            = document.getElementById('ind-bb-lower');
        dom.bbSignal           = document.getElementById('bb-signal');
        dom.bbPositionMarker   = document.getElementById('bb-position-marker');

        // Chart & surface
        dom.candlestickChart   = document.getElementById('candlestick-chart');
        dom.skeletonChart      = document.getElementById('skeleton-chart');
        dom.surfacePlot        = document.getElementById('surface-plot');
        dom.surfaceEmpty       = document.getElementById('surface-empty');

        // Misc
        dom.toastContainer     = document.getElementById('toast-container');
        dom.loadingScreen      = document.getElementById('loading-screen');
    }


    // ─────────────────────────────────────────────
    //  INITIALIZATION
    // ─────────────────────────────────────────────
    function init() {
        cacheDom();

        // ★ IMMEDIATELY hide loading screen — this runs FIRST
        //   before anything that could throw. Even if CDN libs
        //   failed to load the screen WILL disappear.
        if (typeof Animations !== 'undefined') {
            Animations.hideLoadingScreen(800);
        } else {
            // Manual fallback if Animations module didn't load
            setTimeout(() => {
                const ls = document.getElementById('loading-screen');
                if (ls) {
                    ls.classList.add('loaded');
                    setTimeout(() => { ls.style.display = 'none'; }, 1000);
                }
            }, 800);
        }

        try {
            // Initialize Aurora background (Canvas 2D — safe)
            if (typeof AuroraBackground !== 'undefined') {
                AuroraBackground.init();
            }

            // Initialize TradingView candlestick chart (safe)
            if (typeof ChartManager !== 'undefined') {
                ChartManager.initCandlestickChart('candlestick-chart');
            }

            // Staggered card entrance animations + 3D tilt
            if (typeof Animations !== 'undefined') {
                Animations.staggeredEntrance('.glass-card', 80);
                Animations.initAllTiltCards();
            }

            // Setup all event listeners
            setupEventListeners();

            // Load default stock data
            loadStock(state.currentTicker);

            // Check backend model status
            checkModelStatus();

        } catch (e) {
            console.error('Init error:', e);
        }

        console.log(
            '%c✦ StocsAI v3.0 Neural Engine Ready',
            'color: #00d4ff; font-weight: bold; font-size: 14px;'
        );
    }


    // ─────────────────────────────────────────────
    //  EVENT LISTENERS
    // ─────────────────────────────────────────────
    let resizeTimer = null;

    function setupEventListeners() {
        // Ticker search — Enter key
        dom.tickerInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const ticker = dom.tickerInput.value.trim().toUpperCase();
                if (ticker) loadStock(ticker);
            }
        });

        // Predict button
        dom.predictBtn?.addEventListener('click', () => runPrediction());

        // Days slider
        dom.daysSlider?.addEventListener('input', () => {
            const val = dom.daysSlider.value;
            if (dom.daysValue) dom.daysValue.textContent = `${val} days`;
        });

        // Timeframe pills
        document.querySelectorAll('.chart-timeframes .timeframe-btn').forEach((pill) => {
            pill.addEventListener('click', () => {
                document.querySelectorAll('.chart-timeframes .timeframe-btn').forEach((p) =>
                    p.classList.remove('active')
                );
                pill.classList.add('active');

                // Pulse animation feedback
                if (typeof Animations !== 'undefined') {
                    Animations.pulseElement?.(pill);
                }
            });
        });

        // Debounced window resize
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                if (typeof ChartManager !== 'undefined') {
                    const chart = ChartManager.getChart?.();
                    if (chart && dom.candlestickChart) {
                        chart.applyOptions({
                            width: dom.candlestickChart.clientWidth,
                        });
                    }
                }
            }, 250);
        });
    }


    // ─────────────────────────────────────────────
    //  LOAD STOCK DATA
    // ─────────────────────────────────────────────
    async function loadStock(ticker) {
        if (state.isLoading) return;
        state.isLoading = true;
        state.currentTicker = ticker.toUpperCase();
        state.stockValid = false; // assume invalid until proven

        // Update header elements immediately
        const tickerSymbol = document.getElementById('header-ticker-symbol');
        if (tickerSymbol) tickerSymbol.textContent = state.currentTicker;
        if (dom.chartSubtitle) dom.chartSubtitle.textContent = `${state.currentTicker} — Loading...`;
        if (dom.tickerInput) dom.tickerInput.value = state.currentTicker;

        // Show skeleton loaders on metric counters
        showMetricSkeletons(true);

        // Info toast
        showToast(`Loading ${state.currentTicker} data...`, 'info');

        // Clear any previous invalid-ticker overlay
        removeInvalidOverlay();

        try {
            const response = await fetch(`/api/stock/${state.currentTicker}`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const data = await response.json();
            state.stockData = data;
            state.stockValid = true;

            // Enable predict button
            if (dom.predictBtn) {
                dom.predictBtn.disabled = false;
                dom.predictBtn.style.opacity = '1';
                dom.predictBtn.style.pointerEvents = 'auto';
            }

            // Update chart with candlestick data
            if (typeof ChartManager !== 'undefined' && data?.data) {
                ChartManager.updateCandlestickData?.(data.data);
            }

            // Update subtitle
            const name = data?.info?.name || data?.info?.shortName || data?.info?.longName || state.currentTicker;
            if (dom.chartSubtitle) dom.chartSubtitle.textContent = `${state.currentTicker} — ${name}`;

            // Extract metrics from the last data points
            const rows = data?.data || [];
            if (rows.length >= 2) {
                const last = rows[rows.length - 1];
                const prev = rows[rows.length - 2];
                const lastClose = last.close ?? last.Close ?? 0;
                const prevClose = prev.close ?? prev.Close ?? 0;
                const changePct = prevClose ? ((lastClose - prevClose) / prevClose * 100) : 0;
                data.metrics = {
                    current_price: lastClose,
                    change_percent: changePct,
                    volume: last.volume ?? last.Volume ?? 0,
                    day_high: last.high ?? last.High ?? 0,
                    day_low: last.low ?? last.Low ?? 0,
                    open: last.open ?? last.Open ?? 0,
                    previous_close: prevClose,
                };
            }

            // Update metric counters
            updateMetrics(data);

            // Load technical indicators
            loadIndicators(state.currentTicker);

            showToast(`${state.currentTicker} loaded successfully`, 'success');

        } catch (err) {
            console.error('loadStock error:', err);
            state.stockValid = false;
            state.stockData = null;

            // Disable predict button
            if (dom.predictBtn) {
                dom.predictBtn.disabled = true;
                dom.predictBtn.style.opacity = '0.4';
                dom.predictBtn.style.pointerEvents = 'none';
            }

            // Show overlay on the chart area
            showInvalidOverlay(state.currentTicker);

            if (dom.chartSubtitle) {
                dom.chartSubtitle.textContent = `${state.currentTicker} — Not Found`;
            }

            // Clear stale market data
            clearMarketData();

            showToast(`"${state.currentTicker}" is not a valid stock ticker`, 'error');
        } finally {
            state.isLoading = false;
            showMetricSkeletons(false);
        }
    }

    function showInvalidOverlay(ticker) {
        const chart = document.getElementById('candlestick-chart');
        if (!chart) return;

        // Remove previous overlay if any
        removeInvalidOverlay();

        const overlay = document.createElement('div');
        overlay.id = 'invalid-ticker-overlay';
        overlay.style.cssText = `
            position: absolute; inset: 0; z-index: 100;
            display: flex; flex-direction: column;
            align-items: center; justify-content: center;
            background: rgba(10, 10, 30, 0.92);
            border-radius: 12px;
            backdrop-filter: blur(8px);
        `;
        overlay.innerHTML = `
            <div style="font-size: 48px; margin-bottom: 16px; opacity: 0.6;">⚠️</div>
            <div style="font-size: 20px; font-weight: 700; color: #ff6b6b; margin-bottom: 8px;">
                "${ticker}" is not a valid stock ticker
            </div>
            <div style="font-size: 14px; color: #a1a1aa; max-width: 340px; text-align: center; line-height: 1.5;">
                Please enter a valid ticker symbol (e.g. AAPL, GOOGL, TSLA, MSFT)
                or a company name (e.g. Apple, Google, Tesla)
            </div>
        `;

        chart.style.position = 'relative';
        chart.appendChild(overlay);
    }

    function removeInvalidOverlay() {
        const existing = document.getElementById('invalid-ticker-overlay');
        if (existing) existing.remove();
    }

    function clearMarketData() {
        // Reset all metric counters to dashes
        const ids = ['metric-price', 'metric-volume', 'metric-high', 'metric-low', 'metric-open', 'metric-prev-close'];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                const counter = el.querySelector('.counter');
                if (counter) counter.textContent = '—';
            }
        });
        // Reset change badge
        if (dom.metricChangeValue) dom.metricChangeValue.textContent = '';
        if (dom.metricChange) {
            dom.metricChange.classList.remove('positive', 'negative');
        }
    }


    // ─────────────────────────────────────────────
    //  LOAD TECHNICAL INDICATORS
    // ─────────────────────────────────────────────
    async function loadIndicators(ticker) {
        try {
            const response = await fetch(`/api/indicators/${ticker}`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            const raw = data?.latest || data || {};

            // Normalize pandas-ta key names to our convention
            const normalized = {
                rsi:          raw.RSI_14 ?? raw.rsi ?? raw.RSI,
                macd:         raw['MACD_12_26_9'] ?? raw.macd ?? raw.MACD,
                macd_signal:  raw['MACDs_12_26_9'] ?? raw.macd_signal,
                macd_histogram: raw['MACDh_12_26_9'] ?? raw.macd_histogram,
                ema_20:       raw.EMA_20 ?? raw.ema_20,
                sma_20:       raw.SMA_20 ?? raw.sma_20,
                sma_50:       raw.SMA_50 ?? raw.sma_50,
                sma_200:      raw.SMA_200 ?? raw.sma_200,
                bb_upper:     raw['BBU_20_2.0_2.0'] ?? raw['BBU_20_2.0'] ?? raw.bb_upper,
                bb_middle:    raw['BBM_20_2.0_2.0'] ?? raw['BBM_20_2.0'] ?? raw.bb_middle,
                bb_lower:     raw['BBL_20_2.0_2.0'] ?? raw['BBL_20_2.0'] ?? raw.bb_lower,
                price:        raw.Close ?? raw.close ?? raw.price,
            };

            updateIndicators({ indicators: normalized, info: state.stockData?.metrics });
        } catch (err) {
            console.warn('loadIndicators error — using stock data fallback:', err);
            if (state.stockData) {
                updateIndicators(state.stockData);
            }
        }
    }


    // ─────────────────────────────────────────────
    //  UPDATE METRICS (counters + change %)
    // ─────────────────────────────────────────────
    function updateMetrics(data) {
        const info    = data?.info || data?.metrics || data || {};
        const metrics = data?.metrics || info;

        // Resolve values using multiple naming conventions
        const price     = resolve(metrics, 'current_price', 'currentPrice', 'regularMarketPrice', 'price') || 0;
        const changePct = resolve(metrics, 'change_percent', 'changePercent', 'regularMarketChangePercent', 'changePct') || 0;
        const volume    = resolve(metrics, 'volume', 'regularMarketVolume', 'avgVolume') || 0;
        const high      = resolve(metrics, 'day_high', 'dayHigh', 'regularMarketDayHigh', 'high') || 0;
        const low       = resolve(metrics, 'day_low', 'dayLow', 'regularMarketDayLow', 'low') || 0;
        const open      = resolve(metrics, 'open', 'regularMarketOpen', 'Open') || 0;
        const prevClose = resolve(metrics, 'previous_close', 'previousClose', 'regularMarketPreviousClose', 'prevClose') || 0;

        // Animate counter for price
        const priceCounter = dom.metricPrice?.querySelector('.counter');
        animateValue(priceCounter, price, { prefix: '', suffix: '', decimals: 2 });

        // Change badge
        if (dom.metricChangeValue) {
            const sign = changePct >= 0 ? '+' : '';
            dom.metricChangeValue.textContent = `${sign}${changePct.toFixed(2)}%`;
        }
        if (dom.metricChange) {
            dom.metricChange.classList.toggle('positive', changePct >= 0);
            dom.metricChange.classList.toggle('negative', changePct < 0);
        }

        // Volume
        const volCounter = dom.metricVolume?.querySelector('.counter');
        if (volCounter) {
            volCounter.textContent = formatVolume(volume);
        }

        // High
        animateValue(dom.metricHigh?.querySelector('.counter'), high, { decimals: 2 });

        // Low
        animateValue(dom.metricLow?.querySelector('.counter'), low, { decimals: 2 });

        // Open
        animateValue(dom.metricOpen?.querySelector('.counter'), open, { decimals: 2 });

        // Previous Close
        animateValue(dom.metricPrevClose?.querySelector('.counter'), prevClose, { decimals: 2 });

        // Pulse the primary metric block
        const primaryBlock = document.querySelector('.metric-block.primary');
        if (primaryBlock && typeof Animations !== 'undefined') {
            Animations.pulseElement?.(primaryBlock);
        }
    }


    // ─────────────────────────────────────────────
    //  UPDATE TECHNICAL INDICATORS
    // ─────────────────────────────────────────────
    function updateIndicators(data) {
        const ind   = data?.indicators || data?.technicals || data || {};
        const price = resolve(
            data?.info || data?.metrics || data || {},
            'current_price', 'currentPrice', 'price'
        ) || resolve(ind, 'price') || 150;

        // ── RSI ──
        const rsi = resolve(ind, 'rsi', 'RSI', 'rsi_14') ?? 50;
        if (dom.rsiValue) dom.rsiValue.textContent = Number(rsi).toFixed(1);
        if (dom.rsiNeedle) dom.rsiNeedle.style.left = `${Math.min(Math.max(rsi, 0), 100)}%`;
        if (dom.rsiSignal) {
            let rsiText = 'Neutral', rsiClass = 'neutral';
            if (rsi < 30)      { rsiText = 'Oversold';  rsiClass = 'buy';  }
            else if (rsi > 70) { rsiText = 'Overbought'; rsiClass = 'sell'; }
            else               { rsiText = 'Neutral';    rsiClass = 'neutral'; }
            dom.rsiSignal.textContent = rsiText;
            dom.rsiSignal.className = 'signal-badge ' + rsiClass;
        }

        // ── MACD ──
        const macdVal    = resolve(ind, 'macd', 'MACD', 'macd_line') ?? 0;
        const macdSigVal = resolve(ind, 'macd_signal', 'macdSignal', 'signal_line') ?? 0;
        const macdHist   = resolve(ind, 'macd_histogram', 'macdHistogram', 'histogram') ?? (macdVal - macdSigVal);

        if (dom.macdValue) dom.macdValue.textContent = Number(macdVal).toFixed(3);
        if (dom.macdSignalVal) dom.macdSignalVal.textContent = Number(macdSigVal).toFixed(3);

        // Generate histogram bars
        if (dom.macdHistogram) {
            dom.macdHistogram.innerHTML = '';
            const histValues = Array.isArray(ind.macd_hist_array)
                ? ind.macd_hist_array.slice(-20)
                : generateMacdHistBars(macdHist);

            histValues.forEach((val) => {
                const bar = document.createElement('div');
                bar.className = 'macd-bar';
                const absMax = Math.max(...histValues.map(Math.abs), 1);
                const pct = Math.abs(val) / absMax * 100;
                bar.style.height = `${Math.max(pct, 4)}%`;
                bar.style.backgroundColor = val >= 0
                    ? 'var(--accent-green, #22c55e)'
                    : 'var(--accent-red, #ef4444)';
                dom.macdHistogram.appendChild(bar);
            });
        }

        if (dom.macdSignal) {
            const bullish = macdVal > macdSigVal;
            dom.macdSignal.textContent = bullish ? 'Bullish' : 'Bearish';
            dom.macdSignal.className   = 'signal-badge ' + (bullish ? 'buy' : 'sell');
        }

        // ── Moving Averages ──
        const sma20 = resolve(ind, 'sma_20', 'sma20', 'SMA_20', 'SMA20') ?? 0;
        const sma50 = resolve(ind, 'sma_50', 'sma50', 'SMA_50', 'SMA50') ?? 0;
        const ema20 = resolve(ind, 'ema_20', 'ema20', 'EMA_20', 'EMA20') ?? 0;

        if (dom.sma20) dom.sma20.textContent = sma20 ? `$${Number(sma20).toFixed(2)}` : '—';
        if (dom.sma50) dom.sma50.textContent = sma50 ? `$${Number(sma50).toFixed(2)}` : '—';
        if (dom.ema20) dom.ema20.textContent = ema20 ? `$${Number(ema20).toFixed(2)}` : '—';

        setMaSignal(dom.sma20Signal, price, sma20);
        setMaSignal(dom.sma50Signal, price, sma50);
        setMaSignal(dom.ema20Signal, price, ema20);

        // ── Bollinger Bands ──
        const bbUp  = resolve(ind, 'bb_upper', 'bbUpper', 'upperBand', 'upper_band') ?? 0;
        const bbMid = resolve(ind, 'bb_middle', 'bbMiddle', 'middleBand', 'middle_band') ?? 0;
        const bbLow = resolve(ind, 'bb_lower', 'bbLower', 'lowerBand', 'lower_band') ?? 0;

        if (dom.bbUpper)  dom.bbUpper.textContent  = bbUp  ? `$${Number(bbUp).toFixed(2)}`  : '—';
        if (dom.bbMiddle) dom.bbMiddle.textContent = bbMid ? `$${Number(bbMid).toFixed(2)}` : '—';
        if (dom.bbLower)  dom.bbLower.textContent  = bbLow ? `$${Number(bbLow).toFixed(2)}`  : '—';

        // Bollinger signal
        if (dom.bbSignal) {
            let bbText = 'Neutral', bbClass = 'neutral';
            if (bbUp && bbLow) {
                if (price >= bbUp)      { bbText = 'Near Upper Band'; bbClass = 'sell'; }
                else if (price <= bbLow) { bbText = 'Near Lower Band'; bbClass = 'buy';  }
                else                     { bbText = 'Within Bands';    bbClass = 'neutral'; }
            }
            dom.bbSignal.textContent = bbText;
            dom.bbSignal.className   = 'signal-badge ' + bbClass;
        }

        // BB position marker
        if (dom.bbPositionMarker && bbUp && bbLow) {
            const range = bbUp - bbLow || 1;
            const pct = Math.min(Math.max(((price - bbLow) / range) * 100, 2), 98);
            dom.bbPositionMarker.style.left = `${pct}%`;
        }
    }


    // ─────────────────────────────────────────────
    //  RUN PREDICTION
    // ─────────────────────────────────────────────
    async function runPrediction() {
        if (state.isPredicting) return;
        if (!state.stockValid) {
            showToast('Cannot predict on an invalid stock ticker', 'error');
            return;
        }
        state.isPredicting = true;

        const days   = parseInt(dom.daysSlider?.value || '30', 10);
        const epochs = parseInt(dom.epochsInput?.value || '50', 10);

        setButtonLoading(true);
        showTrainingProgress(true);
        setProgress(0);

        showToast(`Generating ${days}-day forecast for ${state.currentTicker}...`, 'info');

        // Start simulated progress (will be killed early on cache hit)
        const progressInterval = simulateProgress();

        try {
            const response = await fetch('/api/predict', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ticker: state.currentTicker,
                    days,
                    epochs,
                }),
            });

            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const result = await response.json();
            state.predictions = result;

            // Snap progress to 100%
            clearInterval(progressInterval);
            setProgress(100);

            // Cache hit: show instant toast
            if (result.cache_hit && result.inference_ms) {
                showToast(`⚡ Instant prediction — ${result.inference_ms}ms (cached model)`, 'success');
            } else {
                showToast('Prediction complete!', 'success');
            }

            // Display results
            try { displayPredictionResults(result, days); } catch (e) {
                console.error('displayPredictionResults error:', e);
            }

            // Add prediction overlay to candlestick chart
            try {
                if (typeof ChartManager !== 'undefined' && result?.predictions && result?.dates) {
                    const overlayData = result.dates.map((date, i) => ({
                        time: String(date).slice(0, 10),
                        value: result.predictions[i],
                    }));
                    ChartManager.addPredictionOverlay?.(overlayData);
                }
            } catch (e) {
                console.error('addPredictionOverlay error:', e);
            }

            // Update 3D surface plot
            try {
                if (typeof ChartManager !== 'undefined') {
                    const basePrice = result.last_actual_price || result.current_price ||
                        resolve(state.stockData?.metrics || {}, 'current_price', 'currentPrice', 'price') || 150;

                    const trend = (result.price_change_pct || result.price_change_percent || 0) / 100 || 0.002;

                    if (dom.surfaceEmpty) dom.surfaceEmpty.style.display = 'none';
                    ChartManager.update3DSurface?.('surface-plot', {
                        days,
                        basePrice,
                        trend,
                    });
                }
            } catch (e) {
                console.error('update3DSurface error:', e);
            }

        } catch (err) {
            console.error('runPrediction error:', err);
            clearInterval(progressInterval);
            showToast('Prediction failed — showing demo results', 'error');
            displayDemoPrediction(days);
        } finally {
            state.isPredicting = false;
            setButtonLoading(false);

            // Hide progress after a beat
            setTimeout(() => showTrainingProgress(false), 1500);
        }
    }


    // ─────────────────────────────────────────────
    //  DISPLAY PREDICTION RESULTS
    // ─────────────────────────────────────────────
    function displayPredictionResults(result, days) {
        // Show results content, hide empty state
        if (dom.resultsEmpty)   dom.resultsEmpty.style.display = 'none';
        if (dom.resultsContent) dom.resultsContent.classList.remove('hidden');

        const predicted  = result.predicted_final_price || resolve(result, 'predicted_price', 'predictedPrice', 'price') || 0;
        const confRaw    = result.confidence_pct;
        const confidence = Array.isArray(confRaw) ? confRaw[confRaw.length - 1] : (confRaw ?? 78);
        const accuracy   = Number(resolve(result, 'accuracy', 'model_accuracy', 'directional_accuracy') ?? 85);
        const lowerBound = result.lower_bound?.[result.lower_bound.length - 1] ?? (predicted * 0.95);
        const upperBound = result.upper_bound?.[result.upper_bound.length - 1] ?? (predicted * 1.05);

        // Current price for comparison
        const currentPrice = result.last_actual_price || resolve(
            state.stockData?.metrics || state.stockData?.info || {},
            'current_price', 'currentPrice', 'price'
        ) || predicted * 0.97;

        // Animate predicted price
        if (dom.resultPrice) {
            dom.resultPrice.textContent = `$${formatNumber(predicted, 2)}`;
            dom.resultPrice.classList.toggle('up', predicted >= currentPrice);
            dom.resultPrice.classList.toggle('down', predicted < currentPrice);
        }

        // Direction arrow
        const goingUp = predicted >= currentPrice;
        if (dom.directionArrow) {
            dom.directionArrow.classList.toggle('up', goingUp);
            dom.directionArrow.classList.toggle('down', !goingUp);
            dom.directionArrow.textContent = goingUp ? '▲' : '▼';
        }

        // Price change + percentage
        const priceChange = predicted - currentPrice;
        const pctChange   = currentPrice ? ((priceChange / currentPrice) * 100) : 0;
        if (dom.resultChange) {
            const sign = priceChange >= 0 ? '+' : '';
            dom.resultChange.textContent = `${sign}$${priceChange.toFixed(2)} (${sign}${pctChange.toFixed(2)}%)`;
            dom.resultChange.style.color = priceChange >= 0
                ? 'var(--accent-green, #22c55e)'
                : 'var(--accent-red, #ef4444)';
        }

        // Confidence bar — the id="confidence-bar" is on the .stat-bar-fill element directly
        if (dom.confidenceBar) {
            dom.confidenceBar.style.transition = 'none';
            dom.confidenceBar.style.width = '0%';
            requestAnimationFrame(() => {
                dom.confidenceBar.style.transition = 'width 1.2s cubic-bezier(0.22,1,0.36,1)';
                dom.confidenceBar.style.width = `${Math.min(Math.max(confidence, 0), 100)}%`;
            });
        }
        if (dom.confidenceValue) dom.confidenceValue.textContent = `${confidence.toFixed(1)}%`;

        // Accuracy bar
        if (dom.accuracyBar) {
            dom.accuracyBar.style.transition = 'none';
            dom.accuracyBar.style.width = '0%';
            requestAnimationFrame(() => {
                dom.accuracyBar.style.transition = 'width 1.2s cubic-bezier(0.22,1,0.36,1)';
                dom.accuracyBar.style.width = `${Math.min(Math.max(accuracy, 0), 100)}%`;
            });
        }
        if (dom.accuracyValue) dom.accuracyValue.textContent = `${accuracy.toFixed(1)}%`;

        // Price range
        if (dom.priceRange) {
            dom.priceRange.textContent = `$${Number(lowerBound).toFixed(2)} — $${Number(upperBound).toFixed(2)}`;
        }

        // Horizon
        if (dom.resultHorizon) {
            dom.resultHorizon.textContent = `${days} day${days !== 1 ? 's' : ''}`;
        }

        // Pulse the results card
        const resultsCard = dom.resultsContent?.closest('.glass-card');
        if (resultsCard && typeof Animations !== 'undefined') {
            Animations.pulseElement?.(resultsCard);
        }
    }


    // ─────────────────────────────────────────────
    //  CHECK MODEL STATUS
    // ─────────────────────────────────────────────
    async function checkModelStatus() {
        try {
            const response = await fetch('/api/model/status');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();

            const isGPU = data?.gpu === true || data?.device === 'cuda' || data?.gpu_available === true;

            // dom.modelStatus IS the .status-dot element
            if (dom.modelStatus) {
                dom.modelStatus.textContent = isGPU
                    ? 'GPU Ready'
                    : (data?.device || 'CPU Mode');
                dom.modelStatus.classList.toggle('offline', !isGPU);
            }
        } catch {
            // Silent fail — keep default UI state
        }
    }


    // ═══════════════════════════════════════════════
    //  DEMO / FALLBACK DATA
    // ═══════════════════════════════════════════════

    /**
     * Generate 6 months of realistic candlestick data + metrics
     * when the API is unreachable.
     */
    function loadDemoData(ticker) {
        // Realistic base prices for well-known tickers
        const basePrices = {
            AAPL: 178, GOOGL: 141, MSFT: 378, TSLA: 245, AMZN: 178,
            META: 485, NVDA: 875, NFLX: 628, AMD: 165, INTC: 42,
        };
        const basePrice = basePrices[ticker] || (100 + Math.random() * 200);

        // Generate 180 days of OHLCV
        const data = [];
        let price = basePrice;
        const now = new Date();

        for (let i = 180; i >= 0; i--) {
            const date = new Date(now);
            date.setDate(date.getDate() - i);

            // Skip weekends
            const dow = date.getDay();
            if (dow === 0 || dow === 6) continue;

            const change = (Math.random() - 0.48) * price * 0.03;
            const open   = price;
            const close  = price + change;
            const high   = Math.max(open, close) + Math.random() * price * 0.01;
            const low    = Math.min(open, close) - Math.random() * price * 0.01;
            const vol    = Math.floor(30_000_000 + Math.random() * 50_000_000);

            data.push({
                time: date.toISOString().split('T')[0],
                open:  +open.toFixed(2),
                high:  +high.toFixed(2),
                low:   +low.toFixed(2),
                close: +close.toFixed(2),
                volume: vol,
            });

            price = close;
        }

        // Feed chart
        if (typeof ChartManager !== 'undefined') {
            ChartManager.updateCandlestickData?.(data);
        }

        // Subtitle
        const names = {
            AAPL: 'Apple Inc.', GOOGL: 'Alphabet Inc.', MSFT: 'Microsoft Corp.',
            TSLA: 'Tesla Inc.', AMZN: 'Amazon.com Inc.', META: 'Meta Platforms',
            NVDA: 'NVIDIA Corp.', NFLX: 'Netflix Inc.', AMD: 'AMD Inc.', INTC: 'Intel Corp.',
        };
        if (dom.chartSubtitle) {
            dom.chartSubtitle.textContent = `${ticker} — ${names[ticker] || ticker} (Demo)`;
        }

        // Current metric values from last bar
        const last = data[data.length - 1];
        const prev = data[data.length - 2];
        const changePct = prev ? ((last.close - prev.close) / prev.close * 100) : 0;

        const demoMetrics = {
            current_price: last.close,
            change_percent: changePct,
            volume: last.volume,
            day_high: last.high,
            day_low: last.low,
            open: last.open,
            previous_close: prev?.close || last.open,
        };

        updateMetrics({ metrics: demoMetrics });

        // Demo indicators
        const rsi = 30 + Math.random() * 40;
        updateIndicators({
            rsi,
            macd: (Math.random() - 0.5) * 4,
            macd_signal: (Math.random() - 0.5) * 3,
            sma_20: last.close * (0.97 + Math.random() * 0.06),
            sma_50: last.close * (0.94 + Math.random() * 0.12),
            ema_20: last.close * (0.97 + Math.random() * 0.06),
            bb_upper: last.close * 1.06,
            bb_middle: last.close,
            bb_lower: last.close * 0.94,
            price: last.close,
        });

        state.stockData = { data, info: { shortName: names[ticker] || ticker }, metrics: demoMetrics };
    }

    /**
     * Generate demo prediction results when the prediction endpoint is unreachable.
     */
    function displayDemoPrediction(days) {
        const currentPrice = resolve(
            state.stockData?.metrics || state.stockData?.info || {},
            'current_price', 'currentPrice', 'price'
        ) || 150;

        const trendMultiplier = 1 + (Math.random() * 0.12 - 0.04);  // slight upward bias
        const predicted       = +(currentPrice * trendMultiplier).toFixed(2);
        const confidence      = +(65 + Math.random() * 25).toFixed(1);
        const accuracy        = +(75 + Math.random() * 18).toFixed(1);
        const spread          = currentPrice * 0.05;

        const demoResult = {
            predicted_price: predicted,
            confidence,
            accuracy,
            lower_bound: +(predicted - spread).toFixed(2),
            upper_bound: +(predicted + spread).toFixed(2),
        };

        setProgress(100);
        displayPredictionResults(demoResult, days);

        // Demo 3D surface
        if (typeof ChartManager !== 'undefined') {
            if (dom.surfaceEmpty) dom.surfaceEmpty.classList.add('hidden');
            ChartManager.update3DSurface?.('surface-plot', {
                days,
                basePrice: currentPrice,
                trend: (predicted - currentPrice) / (currentPrice * days) || 0.002,
            });
        }
    }


    // ═══════════════════════════════════════════════
    //  HELPER FUNCTIONS
    // ═══════════════════════════════════════════════

    /**
     * Toggle the predict button between normal and loading state.
     */
    function setButtonLoading(loading) {
        if (!dom.predictBtn) return;
        dom.predictBtn.disabled = loading;
        dom.predictBtn.classList.toggle('loading', loading);
    }

    /**
     * Show or hide the training progress bar.
     */
    function showTrainingProgress(show) {
        if (!dom.trainingProgress) return;
        dom.trainingProgress.classList.toggle('hidden', !show);
    }

    /**
     * Set the progress bar to a specific percentage.
     */
    function setProgress(pct) {
        const val = Math.min(Math.max(pct, 0), 100);
        if (dom.progressFill) dom.progressFill.style.width = `${val}%`;
        if (dom.progressPct)  dom.progressPct.textContent   = `${Math.round(val)}%`;
    }

    /**
     * Start an interval that slowly fills the progress bar up to 92%
     * to simulate training. Returns the interval ID for clearing.
     */
    function simulateProgress() {
        let current = 0;
        return setInterval(() => {
            // Slow down as we approach 92%
            const remaining = 92 - current;
            const step = Math.max(remaining * 0.04, 0.1);
            current = Math.min(current + step, 92);
            setProgress(current);
        }, 300);
    }

    /**
     * Resolve a value from an object, trying multiple keys in order.
     * Returns the first truthy (or zero) value found.
     */
    function resolve(obj, ...keys) {
        if (!obj) return undefined;
        for (const key of keys) {
            if (obj[key] !== undefined && obj[key] !== null) return obj[key];
        }
        return undefined;
    }

    /**
     * Animate a DOM element's text to a target number.
     */
    function animateValue(element, target, opts = {}) {
        if (!element) return;
        const { decimals = 2, duration = 1800 } = opts;
        const start = parseFloat(element.textContent.replace(/[^0-9.\-]/g, '')) || 0;
        const startTime = performance.now();

        function tick(now) {
            const elapsed = now - startTime;
            const progress = Math.min(elapsed / duration, 1);
            // Ease-out cubic
            const eased = 1 - Math.pow(1 - progress, 3);
            const current = start + (target - start) * eased;
            element.textContent = formatNumber(current, decimals);
            element.dataset.current = current;
            if (progress < 1) requestAnimationFrame(tick);
        }

        requestAnimationFrame(tick);
    }

    /**
     * Animate a stat bar fill to a target percentage.
     */
    function animateStatBar(barEl, targetPct) {
        if (!barEl) return;
        const fill = barEl.querySelector('.stat-bar-fill');
        if (!fill) return;
        // Reset then animate
        fill.style.transition = 'none';
        fill.style.width = '0%';
        requestAnimationFrame(() => {
            fill.style.transition = 'width 1.2s cubic-bezier(0.22,1,0.36,1)';
            fill.style.width = `${Math.min(Math.max(targetPct, 0), 100)}%`;
        });
    }

    /**
     * Format a number with commas and fixed decimals.
     */
    function formatNumber(num, decimals = 2) {
        return Number(num).toLocaleString('en-US', {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
        });
    }

    /**
     * Format large volume numbers (e.g. 45.2M, 1.3B).
     */
    function formatVolume(vol) {
        if (vol >= 1_000_000_000) return (vol / 1_000_000_000).toFixed(2) + 'B';
        if (vol >= 1_000_000)     return (vol / 1_000_000).toFixed(2) + 'M';
        if (vol >= 1_000)         return (vol / 1_000).toFixed(1) + 'K';
        return String(vol);
    }

    /**
     * Set a moving average signal badge (BUY / SELL / —).
     */
    function setMaSignal(el, price, maValue) {
        if (!el) return;
        if (!maValue) {
            el.textContent = '—';
            el.className = 'signal-badge neutral';
            return;
        }
        const isBuy = price > maValue;
        el.textContent = isBuy ? 'BUY' : 'SELL';
        el.className = 'signal-badge ' + (isBuy ? 'buy' : 'sell');
    }

    /**
     * Generate synthetic MACD histogram bars for display.
     */
    function generateMacdHistBars(currentHist) {
        const bars = [];
        let val = currentHist * 0.3;
        for (let i = 0; i < 20; i++) {
            val += (Math.random() - 0.45) * 0.5;
            if (i > 14) val += (currentHist - val) * 0.3;   // converge toward current
            bars.push(+val.toFixed(3));
        }
        return bars;
    }

    /**
     * Toggle skeleton/shimmer state on all metric counters.
     */
    function showMetricSkeletons(show) {
        const counters = document.querySelectorAll('.metric-value .counter');
        counters.forEach((el) => {
            if (typeof Animations !== 'undefined') {
                show ? Animations.addShimmer?.(el) : Animations.removeShimmer?.(el);
            }
        });
    }

    /**
     * Show a toast notification with type: 'success' | 'error' | 'info'.
     */
    function showToast(message, type = 'info') {
        // Use the Animations module toast if available
        if (typeof Animations !== 'undefined' && typeof Animations.showToast === 'function') {
            Animations.showToast(message, type);
            return;
        }

        // Fallback: manual toast
        const container = dom.toastContainer || document.getElementById('toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast toast--${type}`;
        toast.textContent = message;
        toast.style.cssText = `
            padding: 12px 20px;
            margin-bottom: 8px;
            border-radius: 8px;
            font-size: 13px;
            color: #fff;
            background: ${type === 'success' ? 'rgba(34,197,94,0.2)' : type === 'error' ? 'rgba(239,68,68,0.2)' : 'rgba(0,212,255,0.15)'};
            border: 1px solid ${type === 'success' ? 'rgba(34,197,94,0.4)' : type === 'error' ? 'rgba(239,68,68,0.4)' : 'rgba(0,212,255,0.3)'};
            backdrop-filter: blur(12px);
            animation: slideInRight 0.3s ease;
        `;
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 0.3s';
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    }


    // ─────────────────────────────────────────────
    //  BOOT — called at module evaluation time
    // ─────────────────────────────────────────────
    // Self-boot: start init when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        // DOM already parsed (script at end of body)
        init();
    }

    // ─────────────────────────────────────────────
    //  PUBLIC API
    // ─────────────────────────────────────────────
    return {
        init,
        loadStock,
        runPrediction,
        getState: () => ({ ...state }),
    };
})();
