# Leprechaun Social

Served at `social.leprechaunswap.io`. Preview, localhost, and the onion mirror keep the path route `/social`. Preview hosts can opt into subdomain routing with `?__subdomain=social`. Registration is PGP-only: a username plus a public key, proved by decrypting a one-time challenge.

## Accounts

An account is a username plus a PGP public key. There is no email, password, or phone. Registration and login both issue a short-lived, single-use challenge encrypted to that key. The account is created only after the visitor decrypts the challenge and submits the code.

Social accounts are separate from Leprechaun Bazaar accounts. Bazaar still supports password signup; Social does not. The two products share the same Neon Postgres database (or the local SQLite fallback) and reuse the Bazaar OpenPGP helpers, but they use different tables, cookies, and sessions.

The private key never touches the server or the browser. Decrypt with GPG, Kleopatra, or PGPony.

## Sessions

Sessions use a host-only `HttpOnly` cookie named `lb_social`. Production cookies are `Secure`.

## Admin

The handle `snifflz` is always a Social admin. Extra admins are granted with `SOCIAL_ADMINS`, a comma-separated list of usernames or PGP fingerprints. Admins see the same badge style as Bazaar.

## Posts and media

Text posts are about 500 characters. A post can also carry up to 4 attachments: JPEG, PNG, WebP, or GIF (including animated) up to 1 MB each, or MP4/WebM up to 10 MB each and 3 minutes. The server checks magic bytes, not the filename or the browser MIME type, and rejects SVG, HTML, and every other type. Original filenames are never stored.

Images and GIFs are re-encoded with Sharp, which drops EXIF, GPS, XMP, ICC profiles, and comments. MP4 is remuxed with ffmpeg when that tool is present (`-map_metadata -1 -map_chapters -1`); otherwise `udta`/`meta`/`uuid` boxes are removed. WebM is remuxed with an EBML parser that drops the Tags element and the Info title, then rewrites SeekHead and Cue positions. A WebM that cannot be remuxed cleanly is rejected. Duration is read from the container or ffprobe.

Uploads stay same-origin so the onion mirror never talks to a third-party blob host. With JavaScript, the browser sends each file to `/api/social/uploads/*` in chunks under 3 MB. The server checks the session, assembles the file, re-validates type and size, strips metadata, and keeps the result until the post references that upload id. Unattached uploads expire after 30 minutes. Without JavaScript, the post form can still send files, but the whole request must stay under 4 MB; larger videos need JavaScript. A request that reaches the app over that form limit is redirected back to Social with the site error.

Finished media is stored in private Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set. Otherwise the stripped bytes stay in the Social database. Either way, files are served only through `/api/social/media/<id>` after a Social session check. The onion path route uses that same URL.

Posts, replies, and bios can use shortcodes such as `:xmr:`, `:monero:`, or `:leaf:`. The stored text keeps the shortcode. The page renders a whitelisted shortcode as a same-origin image, with the shortcode as the alt text. Coin logos come from `/networks/`. Stoner icons are WebP files under `/social/emoji/`. Unknown codes, including `:zec:`, stay plain text. The composer emoji button has Coins, Stoner, and Emoji tabs. Monero is first on Coins, and the leaf is first on Stoner. Typing `:` plus letters suggests matching shortcodes. Without JavaScript, the composer shows the shortcode list.

Optional clearsigned posts show a Verified signature badge. Encrypted DMs are a follow-up. Pay-with-Monero-to-post is a follow-up.

## Privacy

Rate limits key on username, fingerprint, challenge id, or account id. They live in memory and never persist an IP address. The Social code does not log or store IP addresses, user agents, request headers, filenames, or browser fingerprints. Media rows keep no upload timestamp beyond the post `created_at`. EXIF is stripped before storage and is not written to any table.
