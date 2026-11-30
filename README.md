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

The Stock Analysis page uses `marketDataService` and its normalized provider operations. Finnhub is the default provider. The React app calls only same-origin `/api/market/*` routes; the Node backend reads `process.env.FINNHUB_API_KEY` and authenticates upstream requests with a server-side header. Never put credentials in `VITE_*` variables; Vite exposes those values in browser bundles.

Set `FINNHUB_API_KEY` in the backend environment. `npm run dev` starts the API on `127.0.0.1:3001` and Vite on port 5173, with Vite proxying `/api` to the backend. The backend can also run independently with `node server/index.js`; when deploying, route `/api` to that server and serve the Vite build separately. `.env` files remain ignored by Git.

Set `VITE_MARKET_DATA_PROVIDER=mock` only in development when explicitly testing fixtures. Other unknown provider values disable data instead of silently selecting demo data. Finnhub responses are normalized in `src/services/marketData/providers/finnhubProvider.js`; missing optional fields are `null` and display as N/A. Unsupported or unauthorized upstream data returns a clear unavailable/error state, not synthetic values.

Finnhub integration uses symbol search, US quotes, company profiles, basic financial metrics, earnings, company news, US market status, and OHLCV candles. Historical ranges are mapped to 5-minute candles for 1D, hourly candles for 1W, daily candles through 1Y, and weekly candles for 5Y. Finnhub free-account entitlements vary; unavailable candle, metric, earnings, or news results remain unavailable in MarketPilot.

TTL values are centralized in `shared/marketDataConfig.js` and shared by the browser cache and backend cache. Requests are deduplicated in both layers. The backend applies a bounded exponential cooldown after upstream failures and honors 429 responses without automatically retrying; expired cached responses may be returned with an explicit stale marker. Technical indicators continue to be calculated locally from normalized candles. Signals with fewer than two directional inputs show `INSUFFICIENT DATA`.
