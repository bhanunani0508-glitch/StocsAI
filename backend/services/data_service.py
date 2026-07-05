"""
Data Service Module
-------------------
Handles stock data fetching via yfinance, technical indicator computation
with pandas-ta, and feature preparation for the LSTM model.
"""

import numpy as np
import pandas as pd
import yfinance as yf
import pandas_ta as ta
from sklearn.preprocessing import MinMaxScaler
from typing import Tuple, Optional, Dict, Any


# ---------------------------------------------------------------------------
# Feature columns used by the model (order matters for consistency)
# ---------------------------------------------------------------------------
FEATURE_COLUMNS = [
    "Open", "High", "Low", "Close", "Volume",
    "RSI_14", "MACD_12_26_9", "EMA_20",
    "BBU_20_2.0", "BBL_20_2.0", "ATRr_14",
    "Log_Return"
]

LOOKBACK = 60  # sliding-window length (days)


# ===================================================================== #
#  Public API                                                            #
# ===================================================================== #

def fetch_stock_data(ticker: str, period: str = "5y") -> pd.DataFrame:
    """Download OHLCV data from Yahoo Finance.

    Uses ``yf.Ticker().history()`` instead of ``yf.download()`` because the
    Ticker API handles international exchanges (.NS, .BO, .L, .T, .HK)
    more reliably than the batch-download endpoint.

    Raises:
        ValueError: If the ticker returns no data.
    """
    print(f"[data_service] Fetching {ticker} data for period={period} ...")

    try:
        t = yf.Ticker(ticker)
        df = t.history(period=period, auto_adjust=True)
    except Exception as exc:
        raise ValueError(f"Failed to fetch '{ticker}': {exc}")

    if df is None or df.empty:
        raise ValueError(f"No data returned for ticker '{ticker}'.")

    # Drop non-OHLCV columns that history() adds (Dividends, Stock Splits)
    for col in ["Dividends", "Stock Splits", "Capital Gains"]:
        if col in df.columns:
            df.drop(columns=col, inplace=True)

    # Flatten MultiIndex if present
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.get_level_values(0)

    print(f"[data_service] Fetched {len(df)} rows for {ticker}.")
    return df


def compute_technical_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """Append technical indicators to an OHLCV DataFrame.

    Indicators added:
        * RSI (14)
        * MACD (12, 26, 9) — only the MACD line is kept
        * EMA (20)
        * Bollinger Bands upper / lower (20, 2)
        * ATR (14)
        * SMA (50) and SMA (200)

    Args:
        df: DataFrame with at least ``Open, High, Low, Close, Volume``.

    Returns:
        Copy of *df* with indicator columns appended and leading NaN rows
        dropped.
    """
    df = df.copy()

    # --- Core indicators ---------------------------------------------------
    df.ta.rsi(length=14, append=True)
    df.ta.macd(fast=12, slow=26, signal=9, append=True)
    df.ta.ema(length=20, append=True)
    df.ta.bbands(length=20, std=2, append=True)
    df.ta.atr(length=14, append=True)
    df.ta.sma(length=20, append=True)
    df.ta.sma(length=50, append=True)
    df.ta.sma(length=200, append=True)

    # Compute Log Returns: ln(Close_t / Close_t-1)
    df["Log_Return"] = np.log(df["Close"] / df["Close"].shift(1))

    # Drop rows where indicators haven't warmed up yet
    df.dropna(inplace=True)
    print(f"[data_service] Technical indicators computed – {len(df)} rows remain.")
    return df


def prepare_features(
    df: pd.DataFrame,
    lookback: int = LOOKBACK,
    fit_scaler: bool = True,
    scaler: Optional[MinMaxScaler] = None,
) -> Tuple[np.ndarray, np.ndarray, MinMaxScaler]:
    """Build sliding-window feature matrices for training / inference.

    Args:
        df: DataFrame **with technical indicators already computed**.
        lookback: Number of past days in each sample window.
        fit_scaler: If ``True``, fit a new ``MinMaxScaler``; otherwise use
            the supplied *scaler*.
        scaler: Pre-fitted scaler (required when ``fit_scaler=False``).

    Returns:
        ``(X, y, scaler)`` where *X* has shape
        ``(samples, lookback, n_features)`` and *y* has shape
        ``(samples,)`` with next-day **Close** prices (scaled).
    """
    # Select only the feature columns that exist in the dataframe
    available_cols = [c for c in FEATURE_COLUMNS if c in df.columns]
    if not available_cols:
        raise ValueError("DataFrame has none of the expected feature columns.")

    data = df[available_cols].values.astype(np.float32)

    # Scale
    if fit_scaler:
        scaler = MinMaxScaler(feature_range=(0, 1))
        data = scaler.fit_transform(data)
    else:
        if scaler is None:
            raise ValueError("A pre-fitted scaler must be provided.")
        data = scaler.transform(data)

    # Build sliding windows
    X, y = [], []
    close_idx = available_cols.index("Close")
    for i in range(lookback, len(data)):
        X.append(data[i - lookback : i])
        y.append(data[i, close_idx])

    X = np.array(X, dtype=np.float32)
    y = np.array(y, dtype=np.float32)
    print(f"[data_service] Prepared {X.shape[0]} samples  "
          f"(window={lookback}, features={X.shape[2]}).")
    return X, y, scaler


def get_stock_info(ticker: str) -> Dict[str, Any]:
    """Return key company metadata for *ticker*.

    Returns dict with keys: ``name``, ``sector``, ``industry``,
    ``market_cap``, ``currency``, ``exchange``.
    """
    try:
        info = yf.Ticker(ticker).info
        return {
            "name": info.get("longName") or info.get("shortName", ticker),
            "sector": info.get("sector", "N/A"),
            "industry": info.get("industry", "N/A"),
            "market_cap": info.get("marketCap", 0),
            "currency": info.get("currency", "USD"),
            "exchange": info.get("exchange", "N/A"),
        }
    except Exception as exc:
        print(f"[data_service] Warning – could not fetch info for {ticker}: {exc}")
        return {
            "name": ticker,
            "sector": "N/A",
            "industry": "N/A",
            "market_cap": 0,
            "currency": "USD",
            "exchange": "N/A",
        }
