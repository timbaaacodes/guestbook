# The Munich House Guestbook

A mobile-first, static Digital Guestbook for friends and family hosted on **GitHub Pages**, with optional **Cloudflare R2 + Worker** private photo & data storage so guest photos never touch the GitHub repository.

## Two Modes (Zero-Rewrite Architecture)

1. **V1 Local / Demo Mode (`CLOUDFLARE_API_URL: ''` in `js/config.js`):**
   - Runs 100% in the browser using `localStorage` with seeded Munich entries and illustrated presets.
2. **V2 Private Cloudflare R2 Mode (`CLOUDFLARE_API_URL` set in `js/config.js`):**
   - Requires guests to enter the 4-digit **House PIN** on load.
   - Uploads compressed JPEG blobs into a **private Cloudflare R2 bucket** (`guestbook-private`) — no public bucket access and no photos in GitHub.
   - Issues short-lived HMAC-signed photo URLs only to authenticated guests.

## Deploy the Private Cloudflare R2 Backend

```bash
cd worker
npm install
npx wrangler login
npx wrangler r2 bucket create guestbook-private
npx wrangler secret put AUTH_SECRET   # paste any random 32+ char string
npm run deploy
```

Then copy your deployed Worker URL (`https://guestbook-api.<subdomain>.workers.dev`) into `js/config.js`:

```js
CLOUDFLARE_API_URL: 'https://guestbook-api.<subdomain>.workers.dev'
```

Commit and push `js/config.js` to GitHub.

## Default Demo PINs

- **Guest House PIN:** `1234`
- **Host Admin PIN:** `9999`
