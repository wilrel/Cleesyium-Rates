# Zoada Rates

Zoada Rates is a browser-based funding-rate explorer for Hyperliquid perpetuals. It tracks live funding estimates and settled hourly prints for HYPE, BTC, and ETH.

[Open Zoada Rates](https://zoada.pages.dev/)

The [funding terminal](https://zoada.pages.dev/app/) includes market charts, historical funding by lookback, and open positions from Hyperliquid’s main perpetuals exchange. Trade links open the selected market on Hyperliquid.

The terminal can connect to an injected Ethereum wallet to read the active address and network. It queries positions by public address and leaves order execution to Hyperliquid.

## Run locally

Serve the `dist` directory with any static HTTP server. With Python 3 installed, run this from the repository root.

```sh
python -m http.server 4173 --directory dist
```

Open [localhost:4173](http://localhost:4173/). The site uses HTML, CSS, and JavaScript and runs without a build step.

## Funding data

Market data comes from the public Hyperliquid API. The site refreshes estimates every 20 seconds while visible and fetches settled history after the hour changes. If a refresh fails, the UI labels the last available data or shows an unavailable state. Token icons come from the official Hyperliquid app.

## Deployment

The production site uses the Cloudflare Pages project `zoada`, served at [zoada.pages.dev](https://zoada.pages.dev/). It deploys `dist` as the static output directory. With Wrangler logged in to the Cloudflare account, run this from the repository root.

```sh
npx wrangler pages deploy dist --project-name zoada --branch main
```

If the production domain changes, update the Open Graph and social image URLs in `dist/index.html`.
