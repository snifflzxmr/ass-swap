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

Optional clearsigned posts show a Verified signature badge. Encrypted DMs are a follow-up.

`@username` mentions and http(s) links in posts and bios become same-origin profile links. Signed-in members get an in-app notification center for likes, reposts, follows, replies, and mentions. There is no email or push. The nav badge updates on the same live poll as like counts. Notices can be marked read, and anything older than 90 days is deleted on the next read.

`#tags` in posts and bios become links to a tag page. Signed-in members can search posts, people, and tags. Search queries are not stored. A trending list on the desktop sidebar, and a section on smaller screens, ranks tags from the last two days.

A Swap XMR card in the Social sidebar, and a section on smaller screens, opens the main Leprechaun Swap flow. Clearnet Social uses the swap host. The onion mirror keeps the path link.

Bookmarks are private to the account that saved the post. Members can also make private lists of accounts and open a feed of those accounts’ posts. The owner can rename a list. A missing list, or a list that belongs to someone else, returns not found.

A member can quote another post. The quote is a new post that shows the original underneath. Authors can edit a post for 15 minutes. Edited posts show an Edited marker. Earlier versions are not stored.

A post can include a poll with 2 to 4 options and a duration. Each account gets one vote. Results stay hidden until that account votes or the poll ends. Ban-and-purge removes a banned account's votes and recomputes the remaining totals from the vote rows.

Members can mute accounts and words, and can hide 18+ posts and profiles. Those settings live on the signed-in account. A muted account’s notifications stay out of the list and the unread count. Quote embeds of muted posts, muted-word posts, and 18+ posts or profiles show a hidden placeholder. Muted words also match poll option text. People search and trending tags follow the same 18+ hide setting.

## Verified badge

`/social/verified` sells a lifetime badge for $10 in XMR. The server locks the XMR amount from the same `/api/xmr-price` quote for 30 minutes and shows the address and a QR code. Payment goes to `SOCIAL_VERIFIED_XMR_ADDRESS`. If `SOCIAL_VERIFIED_VIEW_KEY` is also set, each order gets a fresh subaddress. The buyer pastes a transaction id and transaction key. The server checks that proof with the Bazaar Monero verifier (`MONERO_NODE_URL` and the existing fallback nodes), accepts 1 confirmation, and allows up to 2% underpayment. The transaction id is stored only as a SHA-256 hash. The key is not stored. A banned account loses the badge. Admins can grant or revoke it. The handle `snifflz` is verified automatically.

## Bazaar shop link

Profile settings can store one optional Bazaar URL. Allowed links are `https://www.leprechaunswap.io/bazaar/...`, the same path on `https://leprechaunswap.io`, `https://market.leprechaunswap.io/...`, and `http://leprecha4x6re2nyn4vsdj6st6kontreavrrkrgxr3tgi2pzouteq6ad.onion/bazaar/...`. Other hosts, `javascript:`, data URLs, and other schemes are rejected. The profile shows the saved link as “My Bazaar shop” with `rel="noopener noreferrer nofollow"`. Social does not fetch Bazaar listings, share accounts, or check shop ownership. Bazaar still has no Social links, and `/bazaar/chat` still returns 308.

## Share a Bazaar listing

A Bazaar listing page has a Share to Social button. It opens `/social/share?url=` with that listing URL. Signed-out visitors log in and return through the safe `next` path. The composer opens with a short editable note and the listing link. A Social post that contains a live public listing URL shows a preview card built from the same database: image, title, price in XMR, and a View on Bazaar link. The image is served same-origin from the existing listing cover route. A missing or hidden listing falls back to the plain link. Social and Bazaar still do not share accounts or sessions, and Bazaar chat stays retired.

## Privacy

Rate limits key on username, fingerprint, challenge id, or account id. They live in memory and never persist an IP address. The Social code does not log or store IP addresses, user agents, request headers, filenames, or browser fingerprints. Media rows keep no upload timestamp beyond the post `created_at`. EXIF is stripped before storage and is not written to any table.
