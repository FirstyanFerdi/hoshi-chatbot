import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd


def to_jsonable(value):
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        f = float(value)
        return None if np.isnan(f) or np.isinf(f) else f
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, np.ndarray):
        return [to_jsonable(v) for v in value.tolist()]
    return value


def main():
    raw_input = sys.stdin.read()
    payload = json.loads(raw_input)

    model_rel = payload.get("artifactRelPath", "models/deployed/model.joblib")
    features = payload.get("features")
    if not isinstance(features, dict):
        raise ValueError("Field 'features' harus berupa objek JSON.")

    ws_root = Path("/workspace").resolve()
    model_path = (ws_root / model_rel).resolve()
    if not str(model_path).startswith(str(ws_root) + "/"):
        raise ValueError("Jalur model di luar workspace ditolak.")
    if not model_path.is_file():
        raise FileNotFoundError(f"File model tidak ditemukan: {model_rel}")

    model = joblib.load(model_path)
    df = pd.DataFrame([features])

    pred = model.predict(df)[0]
    result = {
        "prediction": to_jsonable(pred),
    }

    if hasattr(model, "predict_proba"):
        try:
            probs = model.predict_proba(df)[0]
            classes = getattr(model, "classes_", list(range(len(probs))))
            result["probabilities"] = {
                str(to_jsonable(cls)): round(float(prob), 6)
                for cls, prob in zip(classes, probs)
            }
        except Exception:
            pass

    print(json.dumps(result))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        sys.exit(1)
