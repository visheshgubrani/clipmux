# Self-hosting without a CDN or a domain

Found on the launch VPS check (2026-11-30): a fresh install serves over
`http://<ip>`, which HTTPS embeds and mobile players refuse, and built-in
delivery from S3/R2 does more storage round trips than it needs. Two pull
requests.

## PR 1 — built-in delivery (Go, launch-safe)

1. **S3 connection pool.** `boundedClient` keeps Go's default of 2 idle
   connections per host; raise it so concurrent viewers reuse TLS
   connections to the store.
2. **One storage call per segment.** `object` HEADs every S3/R2 file before
   reading it. Take the size from the output's manifest (verified at commit,
   already in the delivery cache): a full GET is one `Get`, a Range GET one
   `GetRange`, and only HEAD requests and files the manifest doesn't size
   still HEAD. Commit checks every stored size against the manifest, so the
   two can't disagree.
3. **Per-request parsing out of the hot path.** The cache keeps the parsed
   signing public key, the output's `audio` flag and file sizes, and each
   output's raw `master.m3u8` (immutable; subtitles are still added per
   request).
4. **Caddy compression**, scoped to text, JSON, JavaScript, SVG and HLS
   playlists. Segments, keys, posters and MP4s pass through untouched.

Not doing: pooled copy buffers (one 32 KiB allocation per multi-MB segment)
and ETag/304 (segments are `immutable` and signed URLs change with every
token, so revalidation almost never happens).

## PR 2 — HTTPS and URLs at first run (dashboard, installer, docs)

- A plain-`http://` public or media URL (not loopback) shows a non-blocking
  warning in setup, Settings and Share links: HTTPS pages and mobile players
  refuse plain-HTTP video.
- Reached over `http://<public IPv4>`, setup offers **Try HTTPS now with
  sslip.io**, filling `https://<ip-dashed>.sslip.io` and
  `https://media-<ip-dashed>.sslip.io`. Framed as a trial: sslip.io is not on
  the Public Suffix List, so every sslip.io user shares one Let's Encrypt
  quota, and links break if the IP changes.
- Saving an `https://` URL on another origin offers **Open https://…** (the
  308 and HSTS from D065 take over from there) or continue here.
- The media URL stays visible and its separate-domain advice stays; first
  run labels it optional.
- `install.sh` prints the sslip.io hint after `Open:` (that line unchanged).
- Docs: a domain is the recommended path; no domain → DuckDNS (on the PSL, so
  its own certificate quota and site isolation), sslip.io to try; why plain
  HTTP and self-signed certificates fail; Tailscale Funnel is not for public
  video; what a CDN in front of the media URL caches (public, not signed).

## Later

Let's Encrypt IP-address certificates (GA January 2026, 6-day `shortlived`
profile) would give trusted HTTPS on `https://<ip>` with no third party.
Needs `/_tls/ask` to approve the server's own IP (D023 refuses IPs today) and
Caddy's ACME profile support; recorded in `docs/known-gaps.md`.
