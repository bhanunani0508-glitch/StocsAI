"""StocsAI — Train the model on GPU."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from backend.models.lstm_model import predictor

print("=" * 60)
print("  StocsAI Neural Engine v3.0 — GPU Training")
print("  Time2Vec + Transformer(8h) + BiLSTM + GRN")
print("=" * 60)

result = predictor.train("AAPL", epochs=300)

print("\n" + "=" * 60)
print("  TRAINING COMPLETE")
print("=" * 60)
for k, v in result.items():
    print(f"  {k}: {v}")
print("=" * 60)

print("\n30-day prediction test...")
pred = predictor.predict("AAPL", days=30)
print(f"  Last actual:   ${pred['last_actual_price']}")
print(f"  Day 1 pred:    ${pred['predictions'][0]}")
print(f"  Day 30 pred:   ${pred['predictions'][-1]}")
print(f"  Direction:     {pred['direction']}")
print(f"  Change:        {pred['price_change_pct']}%")
print(f"  Device:        {pred['device']}")
print("=" * 60)
