# Leprechaun seeder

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

## Distributed storage: Kubo pin and WebTorrent anchor

The running Katana service needs an in-place upgrade after this lands. The website deploy does not upgrade the seeder.

Durability is an IPFS pin. Live browser seeding is WebTorrent. The seeder stores ciphertext only. It never receives the passphrase or the vault key.

Install Kubo on the Katana, keep the API on localhost, and do not point the public gateway at a node that will fetch arbitrary CIDs:

```bash
curl -L -o /tmp/kubo.tar.gz https://github.com/ipfs/kubo/releases/download/v0.43.2/kubo_v0.43.2_linux-amd64.tar.gz
tar -xzf /tmp/kubo.tar.gz -C /tmp
sudo bash /tmp/kubo/install.sh
export IPFS_PATH=/mnt/SEAGATE14/leprechaun-seeder/ipfs
ipfs init --profile=server
ipfs config Addresses.API /ip4/127.0.0.1/tcp/5001
ipfs config Addresses.Gateway /ip4/127.0.0.1/tcp/8080
ipfs config --json Gateway.NoFetch true
ipfs config --json Gateway.HTTPHeaders.Access-Control-Allow-Origin '["*"]'
ipfs config --json Gateway.HTTPHeaders.Access-Control-Allow-Methods '["GET"]'
ipfs daemon
```

Put TLS in front of the gateway and the tracker. The vault page is HTTPS, so the browser needs `https://` for the gateway and `wss://` for the tracker. Example with the seeder tracker bound to localhost:

```bash
SEEDER_IPFS=1
SEEDER_IPFS_API=http://127.0.0.1:5001
SEEDER_IPFS_GATEWAY=http://127.0.0.1:8080
SEEDER_TORRENT=1
SEEDER_TRACKER=1
SEEDER_TRACKER_HOST=127.0.0.1
SEEDER_TRACKER_PORT=8742
SEEDER_TRACKER_ANNOUNCE=wss://tracker.example
```

`SEEDER_TRACKER_ANNOUNCE` is the public `wss://` URL browsers use. The tracker and the gateway see CIDs, infohashes, and requester addresses. Content stays encrypted. A public gateway or the public DHT sees the same identifiers. Prefer this self-hosted pair.

Unpinned blocks are garbage-collected. The Katana pin is the anchor. A pin stays until it is removed. The optional qBittorrent mirror is a classic-client copy and does not speak WebRTC to the browser.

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
