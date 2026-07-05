"""
offline_trainer.py — Heavy Batch Training Pipeline
---------------------------------------------------
Fetches 5 years of historical data, trains the StocsAI model on GPU,
and persists model weights + scalers to saved_models/{ticker}/.
Called by the scheduler or on first-ever prediction for a ticker.
"""

import os
import json
import time
import pickle
import numpy as np
import pandas as pd
from pathlib import Path
from typing import Dict, Any, List

import torch
import torch.nn as nn
from torch.utils.data import TensorDataset, DataLoader
from sklearn.preprocessing import MinMaxScaler

from backend.services.data_service import (
    fetch_stock_data,
    compute_technical_indicators,
    FEATURE_COLUMNS,
    LOOKBACK,
)
from backend.models.lstm_model import StocsAIModel, _get_device

MODEL_DIR = Path(__file__).resolve().parent.parent.parent / "saved_models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

TRAINING_EPOCHS = 20  # fixed batch training budget


def train_and_save(ticker: str, epochs: int = TRAINING_EPOCHS) -> Dict[str, Any]:
    """Full offline training pipeline for a single ticker.

    1. Fetch 5y data + indicators
    2. Scale features, build sliding windows
    3. Train StocsAI on GPU (early stopping)
    4. Save model.pt, scaler.pkl, return_scaler.pkl, meta.json
    """
    ticker = ticker.upper()
    device = _get_device()
    start_time = time.time()

    print(f"[offline_trainer] === Training {ticker} ({epochs} epochs) ===")

    # --- Data ---
    df = fetch_stock_data(ticker, period="5y")
    df = compute_technical_indicators(df)

    available_cols = [c for c in FEATURE_COLUMNS if c in df.columns]
    data = df[available_cols].values.astype(np.float32)

    scaler = MinMaxScaler(feature_range=(-1, 1))
    data_scaled = scaler.fit_transform(data)

    return_scaler = MinMaxScaler(feature_range=(-1, 1))
    return_scaler.fit(df[["Log_Return"]].values.astype(np.float32))

    ret_idx = available_cols.index("Log_Return")

    X, y = [], []
    for i in range(LOOKBACK, len(data_scaled)):
        X.append(data_scaled[i - LOOKBACK : i])
        y.append(data_scaled[i, ret_idx])

    X = np.array(X, dtype=np.float32)
    y = np.array(y, dtype=np.float32)

    # --- Split 85/15 chronological ---
    split = int(len(X) * 0.85)
    X_train, X_val = X[:split], X[split:]
    y_train, y_val = y[:split], y[split:]

    train_ds = TensorDataset(
        torch.tensor(X_train, device=device),
        torch.tensor(y_train, device=device),
    )
    val_ds = TensorDataset(
        torch.tensor(X_val, device=device),
        torch.tensor(y_val, device=device),
    )
    train_loader = DataLoader(train_ds, batch_size=128, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=128, shuffle=False)

    # --- Model ---
    n_features = X.shape[2]
    model = StocsAIModel(n_features=n_features, seq_len=LOOKBACK).to(device)

    optimizer = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-3)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingWarmRestarts(
        optimizer, T_0=10, T_mult=2, eta_min=1e-6
    )
    criterion = nn.HuberLoss(delta=1.0)

    best_val_loss = float("inf")
    best_state = None
    patience = 10
    no_improve = 0

    for epoch in range(1, epochs + 1):
        model.train()
        t_losses = []
        for xb, yb in train_loader:
            optimizer.zero_grad()
            loss = criterion(model(xb), yb)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            t_losses.append(loss.item())
        scheduler.step()

        model.eval()
        v_losses = []
        with torch.no_grad():
            for xb, yb in val_loader:
                v_losses.append(criterion(model(xb), yb).item())

        tl, vl = np.mean(t_losses), np.mean(v_losses)

        if vl < best_val_loss:
            best_val_loss = vl
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            no_improve = 0
        else:
            no_improve += 1

        if epoch % 5 == 0 or epoch == 1:
            print(f"  [{ticker}] Epoch {epoch}/{epochs}  loss={tl:.5f}  val={vl:.5f}")

        if no_improve >= patience:
            print(f"  [{ticker}] Early stop at epoch {epoch}")
            break

    if best_state:
        model.load_state_dict(best_state)
        model.to(device)

    # --- Directional accuracy ---
    model.eval()
    with torch.no_grad():
        preds, trues = [], []
        for xb, yb in val_loader:
            preds.append(model(xb).cpu().numpy())
            trues.append(yb.cpu().numpy())
    yp = np.concatenate(preds)
    yt = np.concatenate(trues)
    rp = return_scaler.inverse_transform(yp.reshape(-1, 1)).flatten()
    rt = return_scaler.inverse_transform(yt.reshape(-1, 1)).flatten()
    dir_acc = float(np.mean((rp > 0) == (rt > 0)) * 100)

    # --- Save ---
    save_dir = MODEL_DIR / ticker
    save_dir.mkdir(parents=True, exist_ok=True)

    torch.save(model.state_dict(), str(save_dir / "model.pt"))
    with open(save_dir / "scaler.pkl", "wb") as f:
        pickle.dump(scaler, f)
    with open(save_dir / "return_scaler.pkl", "wb") as f:
        pickle.dump(return_scaler, f)

    meta = {
        "ticker": ticker,
        "n_features": n_features,
        "available_cols": available_cols,
        "lookback": LOOKBACK,
        "model": "StocsAI Neural Engine v3.0",
        "trained_at": time.time(),
        "epochs_run": epoch,
        "best_val_loss": round(best_val_loss, 6),
        "directional_accuracy": round(dir_acc, 1),
    }
    with open(save_dir / "meta.json", "w") as f:
        json.dump(meta, f, indent=2)

    elapsed = round(time.time() - start_time, 1)
    print(f"[offline_trainer] {ticker} saved to {save_dir} ({elapsed}s)")

    return meta


# --- CLI entry point ---
if __name__ == "__main__":
    import sys
    tickers = sys.argv[1:] or ["AAPL"]
    for t in tickers:
        train_and_save(t)
