"""
StocsAI - Entry point
Run: python run.py
"""
import uvicorn
import os
import sys

# Add project root to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

if __name__ == "__main__":
    print("=" * 60)
    print("  StocsAI - Neural Stock Price Predictor")
    print("  Powered by Chronos-2 Foundation Model + GPU")
    print("=" * 60)
    print("  Starting server at http://localhost:8000")
    print("  Press Ctrl+C to stop")
    print("=" * 60)
    
    uvicorn.run(
        "backend.app:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        log_level="info"
    )
