#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
LABEL="com.talentgage.dailysync"
LAUNCH_AGENTS_DIR="${HOME}/Library/LaunchAgents"
PLIST_PATH="${LAUNCH_AGENTS_DIR}/${LABEL}.plist"
BINARY_PATH="${REPO_ROOT}/server/target/release/sync-jobs"
LOG_DIR="${REPO_ROOT}/data/logs"
LOG_PATH="${LOG_DIR}/daily-sync.log"

unload_existing() {
  local uid
  uid="$(id -u)"
  launchctl bootout "gui/${uid}/${LABEL}" >/dev/null 2>&1 || \
    launchctl unload "${PLIST_PATH}" >/dev/null 2>&1 || true
}

if [[ "${1:-}" == "--uninstall" ]]; then
  unload_existing
  rm -f "${PLIST_PATH}"
  echo "Jadwal sinkronisasi harian ${LABEL} telah dihapus."
  exit 0
fi

if [[ ! -x "${BINARY_PATH}" ]]; then
  echo "Biner ${BINARY_PATH} belum ditemukan."
  echo "Jalankan terlebih dahulu: cargo build --release --manifest-path server/Cargo.toml --bin sync-jobs"
  exit 1
fi

mkdir -p "${LAUNCH_AGENTS_DIR}" "${LOG_DIR}"
unload_existing

cat > "${PLIST_PATH}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${BINARY_PATH}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${REPO_ROOT}</string>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>7</integer>
    <key>Minute</key>
    <integer>0</integer>
  </dict>
  <key>RunAtLoad</key>
  <false/>
  <key>StandardOutPath</key>
  <string>${LOG_PATH}</string>
  <key>StandardErrorPath</key>
  <string>${LOG_PATH}</string>
</dict>
</plist>
EOF

UID_NUM="$(id -u)"
launchctl bootstrap "gui/${UID_NUM}" "${PLIST_PATH}" >/dev/null 2>&1 || \
  launchctl load "${PLIST_PATH}"

echo "Jadwal sinkronisasi harian terpasang pada ${PLIST_PATH} (berjalan setiap hari pukul 07:00)."
