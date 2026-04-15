#!/usr/bin/env bash
set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"

# ── Backend setup ──────────────────────────────────────────────────────────────
echo "==> Setting up Python backend..."
cd "$BACKEND"

if [ ! -d ".venv" ]; then
  echo "    Creating virtualenv..."
  python3 -m venv .venv
fi

source .venv/bin/activate
pip install -q --upgrade pip
pip install -q -r requirements.txt

# ── Frontend setup ─────────────────────────────────────────────────────────────
echo "==> Installing frontend dependencies..."
cd "$FRONTEND"
if [ ! -d "node_modules" ]; then
  npm install --silent
fi

# ── Launch both servers ────────────────────────────────────────────────────────
echo ""
echo "  Starting Web Analyser..."
echo "  Backend  → http://localhost:8000"
echo "  Frontend → http://localhost:5173"
echo ""
echo "  NOTE: On first HTTPS capture, trust the mitmproxy CA cert:"
echo "    sudo security add-trusted-cert -d -r trustRoot \\"
echo "      -k /Library/Keychains/System.keychain \\"
echo "      ~/.mitmproxy/mitmproxy-ca-cert.pem"
echo ""

# Start backend in background
cd "$BACKEND"
source .venv/bin/activate
uvicorn main:app --host 0.0.0.0 --port 8000 --reload &
BACKEND_PID=$!

# Start frontend in background
cd "$FRONTEND"
npm run dev &
FRONTEND_PID=$!

# Open the UI
sleep 2
open http://localhost:5173 2>/dev/null || true

# Trap Ctrl+C to kill both
trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit 0" INT TERM

wait $BACKEND_PID $FRONTEND_PID
