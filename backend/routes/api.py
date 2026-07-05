"""
StocsAI API Routes
------------------
FastAPI router for stock data, instant predictions via LivePredictor,
model status, technical indicators, and scheduler management.
"""

import traceback
from difflib import get_close_matches
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.services.data_service import (
    fetch_stock_data,
    compute_technical_indicators,
    get_stock_info,
)
from backend.services.live_predictor import live_predictor
from backend.services.scheduler_service import scheduler

router = APIRouter(prefix="/api", tags=["StocsAI API"])


# ─── Fuzzy Ticker Resolver ────────────────────────────────────────────
# Maps company names, common aliases, and misspellings → real tickers.
# get_close_matches handles typos (GOOGLEEEE → GOOGLE → GOOGL).

_TICKER_ALIASES = {
    # Name → Ticker
    "GOOGLE": "GOOGL", "ALPHABET": "GOOGL",
    "APPLE": "AAPL",
    "MICROSOFT": "MSFT",
    "AMAZON": "AMZN",
    "TESLA": "TSLA",
    "NVIDIA": "NVDA",
    "META": "META", "FACEBOOK": "META",
    "NETFLIX": "NFLX",
    "DISNEY": "DIS",
    "INTEL": "INTC",
    "AMD": "AMD", "ADVANCED MICRO": "AMD",
    "PAYPAL": "PYPL",
    "ADOBE": "ADBE",
    "SALESFORCE": "CRM",
    "UBER": "UBER",
    "SPOTIFY": "SPOT",
    "SNAPCHAT": "SNAP", "SNAP": "SNAP",
    "WALMART": "WMT",
    "COCA-COLA": "KO", "COCACOLA": "KO", "COKE": "KO",
    "PEPSI": "PEP", "PEPSICO": "PEP",
    "JOHNSON": "JNJ", "J&J": "JNJ",
    "VISA": "V",
    "MASTERCARD": "MA",
    "BOEING": "BA",
    "IBM": "IBM",
    "ORACLE": "ORCL",
    "CISCO": "CSCO",
    "QUALCOMM": "QCOM",
    "STARBUCKS": "SBUX",
    "MCDONALDS": "MCD", "MCDONALD": "MCD",
    "NIKE": "NKE",
    "BERKSHIRE": "BRK-B",
    "JPMORGAN": "JPM", "JP MORGAN": "JPM",
    "GOLDMAN": "GS", "GOLDMAN SACHS": "GS",
    "MORGAN STANLEY": "MS",
    "BANK OF AMERICA": "BAC",
    "WELLS FARGO": "WFC",
    "PALANTIR": "PLTR",
    "COINBASE": "COIN",
    "ROBINHOOD": "HOOD",
    "AIRBNB": "ABNB",
    "ZOOM": "ZM",
    "SHOPIFY": "SHOP",
    "BROADCOM": "AVGO",
    "INFOSYS": "INFY",
    "WIPRO": "WIT",
}

# Pre-compute lookup structures
_ALIAS_KEYS = list(set(_TICKER_ALIASES.keys()))
_KNOWN_TICKERS = set(_TICKER_ALIASES.values())

# Cache for Yahoo search results so we don't hit the API repeatedly
_search_cache: dict[str, str | None] = {}


def _search_yahoo(query: str) -> str | None:
    """Search Yahoo Finance for the best matching equity ticker."""
    if query in _search_cache:
        return _search_cache[query]

    try:
        import urllib.request, json
        url = (
            f"https://query2.finance.yahoo.com/v1/finance/search"
            f"?q={query}&quotesCount=5&newsCount=0&listsCount=0"
        )
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode())

        quotes = data.get("quotes", [])
        # Prefer EQUITY type
        for q in quotes:
            if q.get("quoteType") == "EQUITY":
                symbol = q["symbol"]
                _search_cache[query] = symbol
                return symbol
        # Fallback to first result
        if quotes:
            symbol = quotes[0]["symbol"]
            _search_cache[query] = symbol
            return symbol
    except Exception as e:
        print(f"[ticker] Yahoo search failed for '{query}': {e}")

    _search_cache[query] = None
    return None


def resolve_ticker(raw: str) -> str:
    """Resolve a user-typed string to a valid stock ticker.

    Priority:
      1. Already a known valid ticker -> return as-is
      2. Exact alias match (GOOGLE -> GOOGL)
      3. Fuzzy alias match (GOOGLEEEE -> GOOGLE -> GOOGL)
      4. Fuzzy ticker match (AAPLE -> AAPL)
      5. Yahoo Finance live search (TATA -> TATAMOTORS.NS, RELIANCE -> RELIANCE.NS)
      6. Pass through as-is
    """
    clean = raw.upper().strip()

    # 1. Already a valid ticker symbol
    if clean in _KNOWN_TICKERS:
        return clean

    # 2. Exact alias hit
    if clean in _TICKER_ALIASES:
        resolved = _TICKER_ALIASES[clean]
        print(f"[ticker] Resolved '{raw}' -> '{resolved}' (exact alias)")
        return resolved

    # 3. Fuzzy match against alias keys
    fuzzy = get_close_matches(clean, _ALIAS_KEYS, n=1, cutoff=0.6)
    if fuzzy:
        resolved = _TICKER_ALIASES[fuzzy[0]]
        print(f"[ticker] Resolved '{raw}' -> '{resolved}' (fuzzy: '{clean}' ~ '{fuzzy[0]}')")
        return resolved

    # 4. Fuzzy match against known tickers
    fuzzy_t = get_close_matches(clean, list(_KNOWN_TICKERS), n=1, cutoff=0.6)
    if fuzzy_t:
        print(f"[ticker] Resolved '{raw}' -> '{fuzzy_t[0]}' (fuzzy ticker)")
        return fuzzy_t[0]

    # 5. Yahoo Finance live search (handles ANY global stock)
    found = _search_yahoo(clean)
    if found:
        print(f"[ticker] Resolved '{raw}' -> '{found}' (Yahoo search)")
        return found

    # 6. Pass through as-is
    return clean


class PredictRequest(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=10, examples=["AAPL"])
    days: int = Field(default=30, ge=1, le=60)
    epochs: int = Field(default=20, ge=10, le=300)


@router.get("/stock/{ticker}")
async def get_stock_data(ticker: str):
    """Return 2 years of OHLCV + technical indicators."""
    try:
        ticker = resolve_ticker(ticker)
        print(f"[api] GET /api/stock/{ticker}")
        info = get_stock_info(ticker)
        df = fetch_stock_data(ticker, period="2y")
        df = compute_technical_indicators(df)

        records = []
        for date, row in df.iterrows():
            record = {"date": date.isoformat()}
            for col in df.columns:
                val = row[col]
                record[col] = round(float(val), 4) if val is not None else None
            records.append(record)

        return {
            "success": True, "ticker": ticker, "info": info,
            "data": records, "columns": list(df.columns),
            "total_rows": len(records),
        }
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error: {exc}")


@router.post("/predict")
async def predict_stock(req: PredictRequest):
    """Instant prediction via cached model. Falls back to sync training on cache miss."""
    try:
        ticker = resolve_ticker(req.ticker)

        cached = live_predictor.is_model_cached(ticker)
        stale = live_predictor.is_model_stale(ticker) if cached else True
        print(f"[api] POST /api/predict  ticker={ticker}  days={req.days}  "
              f"cached={cached}  stale={stale}")

        result = live_predictor.predict(ticker, days=req.days)
        return {"success": True, **result}

    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Prediction error: {exc}")


@router.get("/model/status")
async def model_status():
    """Return GPU + model status + scheduler info."""
    try:
        import psutil
        status = live_predictor.get_status()
        mem = psutil.virtual_memory()
        status["memory_info"] = {
            "total_gb": round(mem.total / (1024**3), 2),
            "available_gb": round(mem.available / (1024**3), 2),
            "used_pct": mem.percent,
        }
        status["scheduler"] = scheduler.get_status()
        return {"success": True, **status}
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/indicators/{ticker}")
async def get_indicators(ticker: str):
    """Return latest technical indicators for a ticker."""
    try:
        ticker = resolve_ticker(ticker)
        df = fetch_stock_data(ticker, period="1y")
        df = compute_technical_indicators(df)

        latest = df.iloc[-1]
        indicators = {}
        for col in df.columns:
            val = latest[col]
            indicators[col] = round(float(val), 4) if val is not None else None

        history = []
        for date, row in df.tail(60).iterrows():
            rec = {"date": date.isoformat()}
            for col in df.columns:
                val = row[col]
                rec[col] = round(float(val), 4) if val is not None else None
            history.append(rec)

        return {
            "success": True, "ticker": ticker,
            "latest": indicators, "history": history,
            "date": df.index[-1].isoformat(),
        }
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/model/refresh/{ticker}")
async def force_refresh(ticker: str):
    """Manually trigger background retrain for a ticker."""
    ticker = resolve_ticker(ticker)
    scheduler.force_refresh(ticker)
    return {"success": True, "message": f"Background refresh started for {ticker}"}


@router.get("/scheduler/status")
async def scheduler_status():
    """Return scheduler health and per-model freshness."""
    return {"success": True, **scheduler.get_status()}
