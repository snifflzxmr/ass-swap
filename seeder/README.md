# Leprechaun seeder

Dormant. The website no longer includes the Privacy Toolkit, file drop, or vault storage, and it does not call this seeder.

Headless holder for encrypted drop archives. It stores ciphertext and a seed capability. It never receives the decryption key or the plaintext.

Default data directory: `~/leprechaun-seeder/data`. Point `SEEDER_DATA_DIR` at `/mnt/SEAGATE14` if that disk should hold the archives.

The status service binds `127.0.0.1:8741` only.

## Optional qBittorrent mirror

Off unless `SEEDER_QBT_MIRROR=1`. When a share is held, the seeder writes the ciphertext blob and a `.torrent` into dedicated folders. Those folders are only for Leprechaun seeder blobs. Do not point them at a personal download folder or a watch folder that already holds other torrents.

| Variable | Default | Purpose |
| --- | --- | --- |
| `SEEDER_QBT_MIRROR` | off | Set to `1` to enable the mirror |
| `SEEDER_QBT_DATA_DIR` | `~/leprechaun-seeder/qbt/data` | Ciphertext blobs kept by the seeder |
| `SEEDER_QBT_WATCH_DIR` | `~/leprechaun-seeder/qbt/watch` | Dedicated qBittorrent monitored folder. Only `.torrent` files for these blobs |
| `SEEDER_QBT_SAVE_PATH` | same as the data dir | Where qBittorrent should keep the ciphertext |
| `SEEDER_QBT_CATEGORY` | `leprechaun-seeder` | Category to assign to that monitored folder |

On the Katana, with the data disk:

```bash
mkdir -p /mnt/SEAGATE14/leprechaun-seeder/qbt/data /mnt/SEAGATE14/leprechaun-seeder/qbt/watch /mnt/SEAGATE14/leprechaun-seeder/qbt/save
```

Add these to the user service environment, or export them before `node src/daemon.mjs`:

```bash
SEEDER_QBT_MIRROR=1
SEEDER_QBT_DATA_DIR=/mnt/SEAGATE14/leprechaun-seeder/qbt/data
SEEDER_QBT_WATCH_DIR=/mnt/SEAGATE14/leprechaun-seeder/qbt/watch
SEEDER_QBT_SAVE_PATH=/mnt/SEAGATE14/leprechaun-seeder/qbt/save
SEEDER_QBT_CATEGORY=leprechaun-seeder
```

In qBittorrent:

1. Options → Downloads → Automatically add torrents from monitored folder.
2. Add only `SEEDER_QBT_WATCH_DIR`. Do not reuse the folder that watches personal torrents.
3. Set that monitored folder’s override save path to `SEEDER_QBT_SAVE_PATH`.
4. Set the category for torrents added from that folder to `SEEDER_QBT_CATEGORY`.

The BitTorrent copy is reachable only by torrent clients. The website does not read it. The file is still ciphertext. A restore still needs the vault passphrase. Removing a share deletes the blob, the saved copy, and the torrent from these dedicated folders.

Vault backups use the same hold path as drops. A backup expires after 24 hours unless the vault page is open, unlocked, and the backup toggle stays on, in which case the browser renews it. Closing the page stops renewal.

## Distributed storage: WebTorrent anchor

The running Katana service needs an in-place upgrade after this lands. The website deploy does not upgrade the seeder.

The browser encrypts the file, then seeds the ciphertext over WebTorrent while the tab is open. The seeder keeps a WebTorrent anchor seed of that same ciphertext, using WebRTC and outbound connections only. No inbound port is required. The seeder stores ciphertext only. It never receives the passphrase or the vault key.

Peer discovery uses public wss WebTorrent trackers by default:

- `wss://tracker.openwebtorrent.com`
- `wss://tracker.webtorrent.dev`
- `wss://tracker.btorrent.xyz`

Those trackers see the infohash and the address that announces it. This seeder does not use the DHT. Content stays encrypted. A home node does not need to host a public TLS tracker or gateway.

To use a self-hosted tracker instead, set the announce URL browsers and the anchor should use:

```bash
SEEDER_TORRENT=1
SEEDER_TRACKER_ANNOUNCE=wss://tracker.example
```

A local tracker process is optional and off unless `SEEDER_TRACKER=1`. Bind it to localhost and put TLS in front if browsers must reach it:

```bash
SEEDER_TORRENT=1
SEEDER_TRACKER=1
SEEDER_TRACKER_HOST=127.0.0.1
SEEDER_TRACKER_PORT=8742
SEEDER_TRACKER_ANNOUNCE=wss://tracker.example
```

The file stays available only while a seed is running. The Katana anchor is what keeps it alive after the browser tab closes. Remove the hold to stop that seed. The optional qBittorrent mirror is a classic-client copy and does not speak WebRTC to the browser.

Then restart the user service:

```bash
bash seeder/scripts/install-service.sh
systemctl --user restart leprechaun-seeder
```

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
