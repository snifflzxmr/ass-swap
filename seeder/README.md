# Leprechaun seeder

Headless holder for encrypted drop archives. It stores ciphertext and a seed capability. It never receives the decryption key or the plaintext.

Default data directory: `~/leprechaun-seeder/data`. Point `SEEDER_DATA_DIR` at `/mnt/SEAGATE14` if that disk should hold the archives.

The status service binds `127.0.0.1:8741` only.

```bash
node src/daemon.mjs
node src/cli.mjs status
node src/cli.mjs list
node src/cli.mjs remove <share-id>
```

On start, the daemon prints an inbox invite (`inbox1...`). Paste that invite into the drop page when a sender opts in. The sender then uploads ciphertext over WebRTC. After that the sender can close the page. Receivers download from this seeder with the share link.

WebRTC cannot travel over Tor and reveals the seeder public IP to peers. A VPN is recommended. Optional signaling through Tor SOCKS is `SEEDER_TOR_SOCKS=127.0.0.1:9050`.

Logs are aggregate counts only: share count, bytes, and serves. No peer IPs and no share contents.

Install or upgrade:

```bash
bash seeder/scripts/install-service.sh
```

Uninstall:

```bash
bash seeder/scripts/uninstall-service.sh
```

The systemd user unit is installed by the owner. No sudo is required for the files themselves.
