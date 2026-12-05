# Crypto Prices

To install dependencies:

```bash
bun install
```

Run the local `crypto-api` Worker first, then start the client in a second
terminal:

```bash
# From the parent folder
cd crypto-api
bun run dev --port 8787

# In a separate terminal, from the parent folder
cd crypto-client
bun run dev
```

For local overrides, copy `.env.example` to `.env`. The client defaults to `http://127.0.0.1:8787` in development. If the Worker
uses another address, set `VITE_API_BASE_URL` in `crypto-client/.env` and
restart Vite. Verify the Worker by opening `/crypto/coins` at that address.

Build and preview locally with `bun run build` and `bun run preview`. The
existing Cloudflare Pages project builds the production site from `main`
using its configured `VITE_API_BASE_URL`.
