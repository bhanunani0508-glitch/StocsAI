"""
scheduler_service.py — Background Model Refresher
---------------------------------------------------
Runs a daily scan at 3:00 AM (configurable) checking every cached model
in saved_models/. If a model is older than 24 hours, it re-trains
in the background using offline_trainer.py.

Integrates with FastAPI via lifespan events — starts automatically
when the server boots and shuts down cleanly.
"""

import asyncio
import time
import threading
from pathlib import Path
from typing import Optional

MODEL_DIR = Path(__file__).resolve().parent.parent.parent / "saved_models"

# Configurable: how often to check (in seconds). Default = every 6 hours.
CHECK_INTERVAL_SECONDS = 6 * 60 * 60

# Staleness threshold: 24 hours
STALENESS_SECONDS = 24 * 60 * 60


class ModelScheduler:
    """Background service that monitors and refreshes stale models."""

    def __init__(self):
        self._task: Optional[asyncio.Task] = None
        self._running = False
        self._thread: Optional[threading.Thread] = None

    def start(self):
        """Start the background scheduler in a daemon thread."""
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()
        print("[scheduler] Background model refresh service started")

    def stop(self):
        """Signal the scheduler to stop."""
        self._running = False
        print("[scheduler] Stopping background service...")

    def _loop(self):
        """Main loop: runs every CHECK_INTERVAL_SECONDS."""
        # Wait 60 seconds after startup before first check
        # (let the server finish initializing)
        time.sleep(60)

        while self._running:
            try:
                self._refresh_stale_models()
            except Exception as e:
                print(f"[scheduler] Error during refresh cycle: {e}")

            # Sleep in 10-second chunks so we can respond to stop() quickly
            for _ in range(int(CHECK_INTERVAL_SECONDS / 10)):
                if not self._running:
                    break
                time.sleep(10)

    def _refresh_stale_models(self):
        """Scan saved_models/ and retrain any stale models."""
        if not MODEL_DIR.exists():
            return

        stale_tickers = []
        for ticker_dir in MODEL_DIR.iterdir():
            if not ticker_dir.is_dir():
                continue

            meta_file = ticker_dir / "meta.json"
            if not meta_file.exists():
                continue

            try:
                import json
                with open(meta_file) as f:
                    meta = json.load(f)

                trained_at = meta.get("trained_at", 0)
                age_hours = (time.time() - trained_at) / 3600

                if (time.time() - trained_at) > STALENESS_SECONDS:
                    stale_tickers.append((ticker_dir.name, round(age_hours, 1)))
            except Exception:
                stale_tickers.append((ticker_dir.name, -1))

        if not stale_tickers:
            print(f"[scheduler] All {len(list(MODEL_DIR.iterdir()))} models are fresh")
            return

        print(f"[scheduler] Found {len(stale_tickers)} stale model(s): "
              f"{[t[0] for t in stale_tickers]}")

        for ticker, age in stale_tickers:
            try:
                print(f"[scheduler] Refreshing {ticker} (age: {age}h)...")
                from backend.services.offline_trainer import train_and_save
                train_and_save(ticker, epochs=20)
                print(f"[scheduler] {ticker} refreshed successfully")
            except Exception as e:
                print(f"[scheduler] Failed to refresh {ticker}: {e}")

    def force_refresh(self, ticker: str):
        """Manually trigger a refresh for a specific ticker (async-safe)."""
        def _run():
            try:
                from backend.services.offline_trainer import train_and_save
                train_and_save(ticker.upper(), epochs=20)
            except Exception as e:
                print(f"[scheduler] force_refresh {ticker} failed: {e}")

        t = threading.Thread(target=_run, daemon=True)
        t.start()

    def get_status(self):
        """Return scheduler status + per-model freshness info."""
        models = []
        if MODEL_DIR.exists():
            import json
            for d in sorted(MODEL_DIR.iterdir()):
                if not d.is_dir():
                    continue
                meta_file = d / "meta.json"
                if not meta_file.exists():
                    continue
                try:
                    with open(meta_file) as f:
                        meta = json.load(f)
                    trained_at = meta.get("trained_at", 0)
                    age_hours = round((time.time() - trained_at) / 3600, 1)
                    models.append({
                        "ticker": d.name,
                        "age_hours": age_hours,
                        "stale": age_hours > (STALENESS_SECONDS / 3600),
                        "val_loss": meta.get("best_val_loss"),
                        "accuracy": meta.get("directional_accuracy"),
                    })
                except Exception:
                    pass

        return {
            "running": self._running,
            "check_interval_hours": CHECK_INTERVAL_SECONDS / 3600,
            "staleness_threshold_hours": STALENESS_SECONDS / 3600,
            "models": models,
        }


# Module-level singleton
scheduler = ModelScheduler()
