"""
live_predictor.py — Instant Inference Endpoint
------------------------------------------------
Fast path: loads cached model + scaler, fetches only last 60 days of
live market data, runs a forward pass, returns in milliseconds.
Fallback path: trains synchronously on first-ever request for a ticker.
"""

import json
import math
import time
import pickle
import numpy as np
import pandas as pd
from pathlib import Path
from typing import Dict, Any, Optional

import torch
from sklearn.preprocessing import MinMaxScaler

from backend.services.data_service import (
    fetch_stock_data,
    compute_technical_indicators,
    FEATURE_COLUMNS,
    LOOKBACK,
)
from backend.models.lstm_model import StocsAIModel, _get_device

MODEL_DIR = Path(__file__).resolve().parent.parent.parent / "saved_models"

# 24-hour staleness threshold (seconds)
STALENESS_THRESHOLD = 24 * 60 * 60


class LivePredictor:
    """Singleton that loads a cached model and runs inference instantly."""

    def __init__(self):
        self._model: Optional[torch.nn.Module] = None
        self._scaler: Optional[MinMaxScaler] = None
        self._return_scaler: Optional[MinMaxScaler] = None
        self._ticker: Optional[str] = None
        self._meta: Optional[dict] = None
        self._device = None

    # ------------------------------------------------------------------ #
    #  Cache inspection                                                    #
    # ------------------------------------------------------------------ #

    @staticmethod
    def is_model_cached(ticker: str) -> bool:
        """True if a trained model exists on disk for this ticker."""
        path = MODEL_DIR / ticker.upper()
        return (path / "meta.json").exists() and (path / "model.pt").exists()

    @staticmethod
    def is_model_stale(ticker: str) -> bool:
        """True if the cached model is older than STALENESS_THRESHOLD."""
        path = MODEL_DIR / ticker.upper() / "meta.json"
        if not path.exists():
            return True
        try:
            with open(path) as f:
                meta = json.load(f)
            trained_at = meta.get("trained_at", 0)
            return (time.time() - trained_at) > STALENESS_THRESHOLD
        except Exception:
            return True

    @staticmethod
    def get_cached_tickers():
        """Return list of tickers that have cached models."""
        if not MODEL_DIR.exists():
            return []
        return [
            d.name
            for d in MODEL_DIR.iterdir()
            if d.is_dir() and (d / "meta.json").exists()
        ]

    # ------------------------------------------------------------------ #
    #  Model loading (fast — no training, just file I/O)                   #
    # ------------------------------------------------------------------ #

    def _load_model(self, ticker: str) -> bool:
        """Load model weights + scalers from disk. Returns True on success."""
        ticker = ticker.upper()
        path = MODEL_DIR / ticker

        required = ["meta.json", "model.pt", "scaler.pkl", "return_scaler.pkl"]
        if not all((path / f).exists() for f in required):
            return False

        try:
            if self._device is None:
                self._device = _get_device()

            with open(path / "meta.json") as f:
                self._meta = json.load(f)

            n_features = self._meta["n_features"]
            self._model = StocsAIModel(
                n_features=n_features, seq_len=LOOKBACK
            ).to(self._device)
            self._model.load_state_dict(
                torch.load(
                    str(path / "model.pt"),
                    map_location=self._device,
                    weights_only=True,
                )
            )
            self._model.eval()

            with open(path / "scaler.pkl", "rb") as f:
                self._scaler = pickle.load(f)
            with open(path / "return_scaler.pkl", "rb") as f:
                self._return_scaler = pickle.load(f)

            self._ticker = ticker
            return True
        except Exception as e:
            print(f"[live_predictor] Failed to load {ticker}: {e}")
            return False

    # ------------------------------------------------------------------ #
    #  Prediction (instant forward pass)                                   #
    # ------------------------------------------------------------------ #

    def predict(self, ticker: str, days: int = 30) -> Dict[str, Any]:
        """Run instant inference using cached model.

        Fast path: ~200ms (load model + fetch 60d data + forward pass)
        Fallback:  trains synchronously if no cache exists.
        """
        ticker = ticker.upper()
        t0 = time.time()

        # Ensure model is loaded
        if self._model is None or self._ticker != ticker:
            if not self._load_model(ticker):
                # FALLBACK: first-ever request — train synchronously
                print(f"[live_predictor] Cache miss for {ticker} — training now...")
                from backend.services.offline_trainer import train_and_save
                train_and_save(ticker, epochs=20)
                if not self._load_model(ticker):
                    raise RuntimeError(f"Training failed for {ticker}")

        # Trigger background refresh if stale (non-blocking)
        is_stale = self.is_model_stale(ticker)
        if is_stale:
            self._schedule_background_refresh(ticker)

        # Fetch ONLY recent data for the lookback window (fast)
        df = fetch_stock_data(ticker, period="6mo")
        df = compute_technical_indicators(df)

        cols = [c for c in FEATURE_COLUMNS if c in df.columns]
        data = df[cols].values.astype(np.float32)
        data_scaled = self._scaler.transform(data)

        ret_idx = cols.index("Log_Return")

        # Seed the sliding window with the last LOOKBACK days
        window = data_scaled[-LOOKBACK:].copy()
        pred_returns_scaled = []

        self._model.eval()
        with torch.no_grad():
            for _ in range(days):
                inp = torch.tensor(
                    window, dtype=torch.float32, device=self._device
                ).unsqueeze(0)
                pred_ret = self._model(inp).item()
                pred_returns_scaled.append(pred_ret)

                new_row = window[-1].copy()
                new_row[ret_idx] = pred_ret
                window = np.vstack([window[1:], new_row])

        # Inverse-transform to real log returns
        real_log_returns = self._return_scaler.inverse_transform(
            np.array(pred_returns_scaled).reshape(-1, 1)
        ).flatten()

        # Convert to absolute prices
        last_real_price = float(df["Close"].iloc[-1])
        predicted_prices = []
        current_price = last_real_price

        for ret in real_log_returns:
            current_price = current_price * math.exp(ret)
            predicted_prices.append(current_price)

        # Confidence bands
        daily_vol = float(df["Log_Return"].std())
        upper, lower, confidence_pcts = [], [], []

        for i, price in enumerate(predicted_prices):
            conf = max(55.0, 96.0 - i * 1.0)
            margin_factor = math.exp(daily_vol * math.sqrt(i + 1) * 1.96) - 1
            margin = max(price * margin_factor, price * 0.005)
            upper.append(round(price + margin, 2))
            lower.append(round(max(0, price - margin), 2))
            confidence_pcts.append(round(conf, 1))
            predicted_prices[i] = round(price, 2)

        future_dates = pd.bdate_range(
            start=df.index[-1] + pd.Timedelta(days=1), periods=days
        )

        predicted_final = predicted_prices[-1]
        price_change = predicted_final - last_real_price
        elapsed_ms = round((time.time() - t0) * 1000)

        # Release resources (GPU VRAM or CPU RAM) immediately after inference
        self._release_resources()

        return {
            "ticker": ticker,
            "model": "StocsAI Neural Engine v3.0",
            "last_actual_price": round(last_real_price, 2),
            "dates": [d.isoformat() for d in future_dates],
            "predictions": predicted_prices,
            "upper_bound": upper,
            "lower_bound": lower,
            "confidence_pct": confidence_pcts,
            "predicted_final_price": round(predicted_final, 2),
            "price_change": round(price_change, 2),
            "price_change_pct": round((price_change / last_real_price) * 100, 2),
            "direction": "up" if price_change > 0 else "down",
            "device": str(self._device),
            "cache_hit": True,
            "stale": is_stale,
            "inference_ms": elapsed_ms,
        }

    def _release_resources(self):
        """Unload model and free GPU VRAM or CPU RAM."""
        if self._model is not None:
            self._model.cpu()
            del self._model
            self._model = None
        self._ticker = None
        self._device = None
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            torch.cuda.synchronize()
            gpu_cleared = True
        else:
            gpu_cleared = False
        import gc
        gc.collect()
        if gpu_cleared:
            print("[live_predictor] Hardware resources released — GPU VRAM and CPU RAM freed")
        else:
            print("[live_predictor] Hardware resources released — CPU RAM freed")

    def _schedule_background_refresh(self, ticker: str):
        """Fire-and-forget background retrain for a stale model."""
        import threading

        def _retrain():
            try:
                from backend.services.offline_trainer import train_and_save
                print(f"[live_predictor] Background refresh started for {ticker}")
                train_and_save(ticker, epochs=20)
                print(f"[live_predictor] Background refresh done for {ticker}")
            except Exception as e:
                print(f"[live_predictor] Background refresh failed for {ticker}: {e}")

        t = threading.Thread(target=_retrain, daemon=True)
        t.start()

    def get_status(self) -> Dict[str, Any]:
        """Return model + GPU status."""
        status = {
            "model_name": "StocsAI Neural Engine v3.0",
            "architecture": "Time2Vec + Transformer(8h) + BiLSTM + GRN",
            "model_loaded": self._model is not None,
            "current_ticker": self._ticker,
            "pytorch_version": torch.__version__,
            "gpu_available": torch.cuda.is_available(),
            "gpu_name": (
                torch.cuda.get_device_name(0) if torch.cuda.is_available() else None
            ),
            "cached_tickers": self.get_cached_tickers(),
        }
        if torch.cuda.is_available():
            status["gpu_memory_total_gb"] = round(
                torch.cuda.get_device_properties(0).total_memory / 1024**3, 1
            )
        return status


# Module-level singleton
live_predictor = LivePredictor()
