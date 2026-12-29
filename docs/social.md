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

## v1 limits

Text posts only, about 500 characters. No image or file uploads. Optional clearsigned posts show a Verified signature badge. Encrypted DMs are a follow-up. Pay-with-Monero-to-post is a follow-up.

## Privacy

Rate limits key on username, fingerprint, or account id. The Social code does not log or store IP addresses, user agents, or browser fingerprints.
