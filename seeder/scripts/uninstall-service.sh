#!/usr/bin/env bash
set -euo pipefail
DEST="${HOME}/leprechaun-seeder"
if command -v systemctl >/dev/null 2>&1; then
  systemctl --user disable --now leprechaun-seeder >/dev/null 2>&1 || true
  rm -f "${HOME}/.config/systemd/user/leprechaun-seeder.service"
  systemctl --user daemon-reload >/dev/null 2>&1 || true
fi
if [[ -d "$DEST" ]]; then
  rm -rf "$DEST"
fi
echo "Removed $DEST. Data was deleted with the install directory."
echo "If you kept archives elsewhere, that path was not touched."
