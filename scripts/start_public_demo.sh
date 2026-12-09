#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

PORT="${TALENTGAGE_PORT:-8765}"
HEALTH_URL="http://127.0.0.1:${PORT}/api/health"
BIN_PATH="./server/target/release/talentgage-server"

export TALENTGAGE_ALLOW_TUNNEL=1

if [ ! -f "frontend/dist/index.html" ]; then
  echo "Membangun antarmuka frontend..."
  npm run build:react
fi

if [ ! -x "$BIN_PATH" ]; then
  echo "Membangun server rilis TalentGage..."
  cargo build --release --manifest-path server/Cargo.toml
fi

STARTED_SERVER=0
SERVER_PID=""

cleanup() {
  if [ "$STARTED_SERVER" -eq 1 ] && [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    echo ""
    echo "Menghentikan server TalentGage (PID $SERVER_PID)..."
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

if curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
  echo "Server TalentGage sudah aktif di http://127.0.0.1:${PORT}."
  echo "Catatan: pastikan server yang berjalan memakai TALENTGAGE_ALLOW_TUNNEL=1 agar host tunnel diizinkan."
else
  echo "Menjalankan server TalentGage di http://127.0.0.1:${PORT} (mode tunnel aktif)..."
  TALENTGAGE_ALLOW_TUNNEL=1 TALENTGAGE_PORT="$PORT" "$BIN_PATH" &
  SERVER_PID=$!
  STARTED_SERVER=1

  READY=0
  for _ in $(seq 1 30); do
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      echo "Server berhenti lebih awal saat startup." >&2
      exit 1
    fi
    if curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
      READY=1
      break
    fi
    sleep 0.5
  done

  if [ "$READY" -ne 1 ]; then
    echo "Server TalentGage belum merespons di $HEALTH_URL." >&2
    exit 1
  fi
  echo "Server TalentGage siap."
fi

if command -v cloudflared >/dev/null 2>&1; then
  echo "Membuka tunnel publik melalui cloudflared ke http://127.0.0.1:${PORT}..."
  cloudflared tunnel --url "http://127.0.0.1:${PORT}"
else
  echo "Perintah cloudflared tidak ditemukan di sistem ini."
  echo "Alternatif cepat:"
  echo "  1. Pasang cloudflared (misalnya: brew install cloudflared), lalu jalankan ulang npm run demo:public."
  echo "  2. Atau gunakan Tailscale Funnel:"
  echo "     - Terminal 1: TALENTGAGE_ALLOW_TUNNEL=1 npm start"
  echo "     - Terminal 2: tailscale funnel ${PORT}"
  exit 1
fi
