# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Market data architecture

The Stock Analysis page uses `marketDataService` as its only data access layer. The service delegates to provider adapters implementing the normalized operations `searchSymbols`, `getQuote`, `getHistoricalPrices`, `getCompanyProfile`, `getFundamentals`, `getEarnings`, `getNews`, `getMarketStatus`, and `getMarketIndices`. Adapters return `{ data, metadata }`; metadata carries provider, timestamp, market status, currency, exchange, real-time/delayed flags, and delay minutes.

In Vite development, the provider defaults to the deterministic `mock` adapter. Its fixtures and generated OHLCV candles are synthetic, use a fixed historical timestamp, and are marked `DEMO DATA`. Copy `.env.example` to a local `.env` to keep that mode explicit, or set `VITE_MARKET_DATA_PROVIDER=none` to disable demo data. Production builds default to `none`; no live provider is selected or contacted. `.env` files are ignored by Git. Never put credentials in `VITE_*` variables: Vite exposes those in browser bundles.

The normalized historical-price operation returns OHLCV observations with ISO timestamps. Growth rates in the normalized fundamentals model are decimal fractions (for example, `0.05` means 5%); monetary values are numbers in the quote currency, and absent values are `null`.

### Adding a provider

Implement the normalized operations in a new adapter under `src/services/marketData/providers/`. The adapter must translate provider responses into the current internal models, preserve timestamps and delay metadata, represent unavailable optional fields as `null`, and throw typed errors for invalid symbols, rate limits, and failed requests. Register/select it in `marketDataService.js`. Keep provider credentials on a future MarketPilot backend and have the browser service call that backend; do not make a credential-bearing provider request directly from React.

Cache durations are centralized in `MARKET_DATA_CACHE_TTL`. Technical calculations live in `src/analytics/technicalIndicators.js`; the transparent, data-derived signal rules live in `src/analytics/marketAnalysis.js`. Demo news is intentionally empty so synthetic current headlines are never presented as reporting.

### Before connecting a live provider

Select a provider after reviewing its current free-tier quotas, supported US/European exchanges, quote delays, historical OHLCV coverage, fundamentals and earnings completeness, news availability, CORS/server-side requirements, and licensing/redistribution terms. Implement and test its adapter, route requests through a backend before handling private API credentials, and verify the provider's metadata and rate-limit behavior before enabling it in production.
