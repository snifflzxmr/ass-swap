#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${HOME}/leprechaun-seeder"
BACKUP="${HOME}/leprechaun-seeder.bak"
if [[ -d "$DEST" ]]; then
  rm -rf "$BACKUP"
  mv "$DEST" "$BACKUP"
fi
mkdir -p "$DEST"
cp -a "$ROOT/." "$DEST/"
if [[ -d "$BACKUP/data" && ! -d "$DEST/data" ]]; then
  mv "$BACKUP/data" "$DEST/data"
fi
if [[ -f "$DEST/package.json" ]]; then
  (cd "$DEST" && npm install --omit=dev)
fi
echo "Installed to $DEST"
echo "Start without systemd: node $DEST/src/daemon.mjs"
echo "systemd user unit, run yourself:"
echo "  mkdir -p ~/.config/systemd/user"
echo "  cp $DEST/systemd/leprechaun-seeder.service ~/.config/systemd/user/"
echo "  systemctl --user daemon-reload"
echo "  systemctl --user enable --now leprechaun-seeder"
echo "Rollback: bash $DEST/scripts/install-service.sh after restoring $BACKUP, or:"
echo "  rm -rf $DEST && mv $BACKUP $DEST"
