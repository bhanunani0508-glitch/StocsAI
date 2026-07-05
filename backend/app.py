"""
StocsAI - FastAPI Application
"""
import os
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from backend.routes.api import router as api_router

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

app = FastAPI(
    title="StocsAI - Stock Price Predictor",
    description="Transformer + BiLSTM hybrid model with GPU acceleration.",
    version="3.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"],
)

app.include_router(api_router)


@app.on_event("startup")
async def startup_event():
    print("=" * 60)
    print("  StocsAI Neural Engine v3.0")
    print("  Batch Training + Real-Time Inference Pipeline")
    print("=" * 60)
    try:
        import torch
        gpu = torch.cuda.is_available()
        print(f"  PyTorch  : {torch.__version__}")
        print(f"  CUDA     : {gpu} ({torch.cuda.get_device_name(0) if gpu else 'N/A'})")
    except ImportError:
        print("  PyTorch  : Not yet installed")
    print(f"  Frontend : {FRONTEND_DIR}")

    # Ensure directories exist
    (BASE_DIR / "saved_models").mkdir(parents=True, exist_ok=True)
    FRONTEND_DIR.mkdir(parents=True, exist_ok=True)

    # Start background scheduler
    from backend.services.scheduler_service import scheduler
    scheduler.start()
    print("  Scheduler: Started (checks every 6h, staleness=24h)")
    print("=" * 60)


@app.on_event("shutdown")
async def shutdown_event():
    from backend.services.scheduler_service import scheduler
    scheduler.stop()
    print("[app] Scheduler stopped")


@app.get("/")
async def serve_root():
    index = FRONTEND_DIR / "index.html"
    if index.exists():
        return FileResponse(str(index))
    return {"message": "StocsAI API — visit /docs"}

app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="static")
