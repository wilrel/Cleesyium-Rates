# Cleesyium Rates

Cleesyium Rates is a browser-based funding-rate explorer for Hyperliquid perpetuals. It tracks HYPE, BTC, and ETH, visualizes hourly funding prints, and models the cash flows of paying or receiving a fixed rate.

[Open Cleesyium Rates](https://cleesyium.pages.dev/)

## Run locally

Serve the `dist` directory with any static HTTP server. With Python 3 installed, run this from the repository root.

```sh
python -m http.server 4173 --directory dist
```

Open [localhost:4173](http://localhost:4173/). The site uses HTML, CSS, and JavaScript and runs without a build step.

## Funding data

The default feed advances by one simulated hour every four seconds. Add `?feed=live` to request public Hyperliquid funding data. The simulator uses illustrative fixed rates and excludes fees.

## Deployment

The production site uses Cloudflare Pages. Deploy `dist` as the static output directory. If the production domain changes, update the Open Graph and social image URLs in `dist/index.html`.
