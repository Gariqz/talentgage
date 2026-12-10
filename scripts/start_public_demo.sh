#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

PORT="${TALENTGAGE_PORT:-8765}"
NO_TUNNEL="${TALENTGAGE_NO_TUNNEL:-0}"
HEALTH_URL="http://127.0.0.1:${PORT}/api/health"
BIN_PATH="./server/target/release/talentgage-server"

if [ ! -f "frontend/dist/index.html" ]; then
  echo "Membangun antarmuka frontend..."
  npm run build:react
fi

if [ ! -x "$BIN_PATH" ]; then
  echo "Membangun server rilis TalentGage..."
  npm run build:server
fi

STARTED_SERVER=0
SERVER_PID=""
TUNNEL_PID=""

cleanup() {
  if [ -n "$TUNNEL_PID" ] && kill -0 "$TUNNEL_PID" 2>/dev/null; then
    echo ""
    echo "Menghentikan tunnel publik Cloudflare (PID $TUNNEL_PID)..."
    kill "$TUNNEL_PID" 2>/dev/null || true
    wait "$TUNNEL_PID" 2>/dev/null || true
  fi
  if [ "$STARTED_SERVER" -eq 1 ] && [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "Menghentikan server TalentGage (PID $SERVER_PID)..."
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

if curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
  if [ "$NO_TUNNEL" != "1" ] && ! curl -sf -H "Host: probe.trycloudflare.com" "$HEALTH_URL" >/dev/null 2>&1; then
    EXISTING_PIDS="$(lsof -ti "tcp:${PORT}" 2>/dev/null || true)"
    RESTARTED=0
    for pid in $EXISTING_PIDS; do
      if ps -p "$pid" -o command= 2>/dev/null | grep -q "talentgage-server"; then
        echo "Memulai ulang server lokal di port ${PORT} agar mode tunnel aktif..."
        kill "$pid" 2>/dev/null || true
        RESTARTED=1
      fi
    done
    if [ "$RESTARTED" -eq 1 ]; then
      for _ in $(seq 1 20); do
        if ! curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
          break
        fi
        sleep 0.25
      done
    else
      echo "Port ${PORT} sedang dipakai proses lain tanpa dukungan tunnel. Atur TALENTGAGE_PORT atau bebaskan port tersebut." >&2
      exit 1
    fi
  else
    echo "Server TalentGage sudah aktif di http://127.0.0.1:${PORT}."
  fi
fi

if ! curl -sf "$HEALTH_URL" >/dev/null 2>&1; then
  if [ "$NO_TUNNEL" = "1" ]; then
    echo "Menjalankan server TalentGage lokal di http://127.0.0.1:${PORT}..."
    TALENTGAGE_PORT="$PORT" "$BIN_PATH" &
  else
    echo "Menjalankan server TalentGage di http://127.0.0.1:${PORT}..."
    TALENTGAGE_ALLOW_TUNNEL=1 TALENTGAGE_PORT="$PORT" "$BIN_PATH" &
  fi
  SERVER_PID=$!
  STARTED_SERVER=1

  READY=0
  for _ in $(seq 1 30); do
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      echo "Server TalentGage berhenti lebih awal saat startup." >&2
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
fi

if [ "$NO_TUNNEL" = "1" ]; then
  echo "Lokal  : http://127.0.0.1:${PORT} (atau http://localhost:${PORT})"
  echo "Tekan Ctrl+C untuk menghentikan server."
  if [ "$STARTED_SERVER" -eq 1 ]; then
    wait "$SERVER_PID"
  fi
  exit 0
fi

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "Tunnel publik belum aktif karena perintah cloudflared tidak ditemukan."
  echo "Lokal  : http://127.0.0.1:${PORT} (atau http://localhost:${PORT})"
  echo "Pasang cloudflared (misalnya: brew install cloudflared) agar link publik dibuat otomatis saat npm start."
  if [ "$STARTED_SERVER" -eq 1 ]; then
    wait "$SERVER_PID"
  fi
  exit 0
fi

mkdir -p .talentgage-data
TUNNEL_LOG=".talentgage-data/cloudflared.log"
: > "$TUNNEL_LOG"

cloudflared tunnel --protocol http2 --url "http://127.0.0.1:${PORT}" > "$TUNNEL_LOG" 2>&1 &
TUNNEL_PID=$!

PUBLIC_URL=""
for _ in $(seq 1 40); do
  if ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
    break
  fi
  PUBLIC_URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -n 1 || true)"
  if [ -n "$PUBLIC_URL" ] && grep -q "Registered tunnel connection" "$TUNNEL_LOG" 2>/dev/null; then
    break
  fi
  sleep 0.5
done

echo ""
echo "TalentGage aktif:"
echo "  Lokal  : http://127.0.0.1:${PORT} (atau http://localhost:${PORT})"
if [ -n "$PUBLIC_URL" ]; then
  echo "  Publik : ${PUBLIC_URL}"
elif kill -0 "$TUNNEL_PID" 2>/dev/null; then
  echo "  Publik : masih menghubungkan tunnel Cloudflare (lihat $TUNNEL_LOG)"
else
  echo "  Publik : tunnel publik tidak aktif (cek koneksi internet atau $TUNNEL_LOG); server lokal tetap berjalan."
  TUNNEL_PID=""
fi
echo "Tekan Ctrl+C untuk menghentikan server dan tunnel."
echo ""

while true; do
  if [ "$STARTED_SERVER" -eq 1 ] && ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "Server TalentGage berhenti." >&2
    exit 1
  fi
  if [ -n "$TUNNEL_PID" ] && ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
    echo "Tunnel publik terhenti; server lokal tetap aktif di http://127.0.0.1:${PORT}." >&2
    TUNNEL_PID=""
    if [ "$STARTED_SERVER" -eq 1 ]; then
      wait "$SERVER_PID" || true
    fi
    exit 0
  fi
  if [ "$STARTED_SERVER" -eq 0 ] && [ -n "$TUNNEL_PID" ]; then
    wait "$TUNNEL_PID" || true
    exit 0
  fi
  if [ "$STARTED_SERVER" -eq 0 ] && [ -z "$TUNNEL_PID" ]; then
    exit 0
  fi
  sleep 2
done
