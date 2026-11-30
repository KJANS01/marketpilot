# MarketPilot market data

## Provider responsibilities

The Stock Analysis page calls same-origin `/api/market/*` routes only. The Node backend authenticates to both providers; credentials are read from server process environment variables and must never be placed in `VITE_*` variables:

- Finnhub: latest quote, company profile, fundamentals, earnings, company news, symbol search, and US market status.
- Alpaca: active US equity directory and historical/intraday US stock OHLCV bars.

Alpaca requests use the official Market Data endpoint `GET https://data.alpaca.markets/v2/stocks/{symbol}/bars`, authenticated server-side with `APCA-API-KEY-ID` and `APCA-API-SECRET-KEY`. Requests explicitly select the `iex` feed and split-adjusted bars. MarketPilot does not use Alpaca trading, order, account, or position endpoints.

The directory uses the read-only Alpaca assets endpoint `GET https://api.alpaca.markets/v2/assets?status=active&asset_class=us_equity`, authenticated server-side with the same headers. Active securities are retained only for supported US exchanges. The response exposes provider-supplied security type when present; Alpaca's assets response may not distinguish stock versus ETF for every listing, in which case MarketPilot displays `N/A`.

The backend normalizes bars to `{ timestamp, open, high, low, close, volume }` and returns source metadata, including the IEX feed and latest bar time. Intraday data is identified as IEX; MarketPilot does not claim SIP/consolidated coverage. The chart keeps OHLCV history from Alpaca and displays Finnhub's latest quote separately, without changing completed bars. No synthetic candles are mixed into real-provider responses.

## Chart ranges and caching

| Range | Alpaca timeframe | Backend TTL |
| --- | --- | --- |
| 1D | 5Min | 5 minutes |
| 1W | 15Min | 5 minutes |
| 1M | 1Hour | 5 minutes |
| 3M | 1Day | 6 hours |
| 6M | 1Day | 6 hours |
| 1Y | 1Day | 6 hours |
| 5Y | 1Week | 6 hours |

TTL values are centralized in `shared/marketDataConfig.js`. Backend cache entries and in-flight request deduplication are shared across users of the same Node process. Expired cache entries are returned with a stale marker if an upstream refresh fails. 429 responses are handled without aggressive automatic retries; bounded exponential cooldown prevents repeated calls while the provider is limiting requests. Finnhub retains its own existing TTLs and server-side cache.

## Local development

For local development, provide the following in the server environment (not Vite):

- `FINNHUB_API_KEY`
- `ALPACA_API_KEY`
- `ALPACA_SECRET_KEY`
- `SEC_CONTACT_EMAIL` (server-side EDGAR User-Agent contact; no SEC API key is used)

`npm run dev` starts the API on `127.0.0.1:3001` and Vite on port 5173, with Vite proxying `/api` to the backend. The backend can also run independently with `node server/index.js`. `.env` files remain ignored by Git.

On Vercel, the Vite build is served as static files and `api/[...path].js` forwards every `/api/...` request to the existing `server/marketApi.js` HTTP handler. Configure `FINNHUB_API_KEY`, `ALPACA_API_KEY`, `ALPACA_SECRET_KEY`, and `SEC_CONTACT_EMAIL` as server-side environment variables. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the frontend if Supabase is enabled; these two values are public client configuration. No provider credentials or other Supabase variables are exposed to the Vite bundle. Optional frontend flags are `VITE_MARKET_DATA_PROVIDER` and `VITE_STOCK_UNIVERSE_ENABLED`.

Vercel function memory is per-instance and temporary. The API's market-data cache and in-flight request deduplication are opportunistic and may be lost between invocations or differ across instances. Provider rate-limit/backoff counters and the SEC request scheduler are likewise instance-local; enforcing provider quotas globally across scaled functions requires shared rate-limit/scheduler state. Screening sessions and their generated pages are also held in memory; reliable session continuation, cancellation, and page retrieval across function instances or cold starts require persistent shared storage. The existing behavior is retained without treating any in-memory state as durable.

`VITE_MARKET_DATA_PROVIDER=mock` is an explicit development/test-only option. Otherwise Finnhub remains the browser service facade for all MarketPilot API operations, including the Alpaca-backed historical endpoint. Unknown provider values disable data rather than silently selecting demo data. Missing fundamentals remain unavailable/N/A. Technical indicators (RSI 14, SMA 20/50/200, EMA 12/26, MACD, 20-period average volume, relative volume, and trend context) are calculated locally from Alpaca candles.

MarketPilot signals are informational, not financial advice. A directional signal requires at least two technical checks, one directional fundamental measure, and usable historical volume; otherwise the result is `INSUFFICIENT DATA`.

## Company research and Stock Universe

The Stock Universe implementation is retained but hidden behind `VITE_STOCK_UNIVERSE_ENABLED`, which defaults to `false` for the closed beta. Users see a Coming Soon notice instead of the screener while disabled. Set the flag to `true` and rebuild/restart the frontend to restore it. When enabled, opening the universe, editing filters, and selecting a preset only use the cached directory and local state. Pressing Apply Filters starts one server-side screening session; the backend evaluates bounded candidate passes and only confirmed matches enter the results table.

| MarketPilot route | Purpose |
| --- | --- |
| `GET /api/market/universe` | Cached Alpaca active-US-equity directory (24-hour server cache) |
| `GET /api/market/universe/enrich?symbols=...` | Quote and fundamentals for up to 10 symbols; `technical=true` and `earnings=true` opt into those additional datasets |
| `POST /api/screener/run` | Creates a bounded progressive screening session from normalized filters and optional directory constraints |
| `POST /api/screener/session/:id/next` | Evaluates the next bounded candidate pass |
| `POST /api/screener/session/:id/resume` | Resumes a paused session after a provider interruption or budget pause |
| `POST /api/screener/session/:id/cancel` | Stops further candidate enrichment while retaining evaluated results |
| `GET /api/screener/session/:id/page/:page` | Reads a cached, generated result page without provider requests |
| `DELETE /api/screener/session/:id` | Deletes a screening session and its cached pages |
| `GET /api/market/financials?symbol=...&period=annual\|quarterly` | SEC EDGAR Company Facts normalized annual/quarterly statements; Finnhub reported statements are used only when SEC data cannot be retrieved and ticker mapping is valid |

SEC uses the official `company_tickers_exchange.json` ticker/CIK directory and `data.sec.gov/api/xbrl/companyfacts/CIK##########.json`. The backend normalizes 10-K/10-Q facts, selects the latest filing for each aligned fiscal period, keeps annual and quarterly data separate, and records filing/accession provenance. Revenue tags take precedence in this order: `RevenueFromContractWithCustomerExcludingAssessedTax`, `SalesRevenueNet`, then `Revenues`. Other statement concepts use a single explicit US-GAAP tag precedence list in `server/secEdgarProvider.js`; semantically different concepts are not substituted.

SEC responses and ticker mappings use a shared 24-hour backend cache and in-flight request deduplication. A shared request scheduler spaces SEC request starts at least 250 ms apart (4 requests/second maximum); 403/429 responses start a bounded exponential cooldown without automatic retries. If a refresh fails, cached statements are returned with `stale` and the original cache timestamp. Configure `SEC_CONTACT_EMAIL` so the backend sends `MarketPilot/1.0 (email)` as its descriptive SEC User-Agent. This value stays server-side.

Standalone quarter facts are preferred. Compatible YTD reports are differenced to calculate Q2/Q3; Q4 is derived from annual less Q1–Q3 only when fiscal period starts/ends and units align. EPS is not derived from YTD or annual values because per-share weighted-average denominators make subtraction unreliable. TTM values require four consecutive quarters; CAGR requires positive values at both endpoints. FCF, ratios, ROE, and FCF yield are calculated only when their inputs and currencies are compatible; ROE additionally requires both opening and closing equity.

Universe results use AND semantics for active conditions. Missing metrics required by an active filter are excluded from Matches, never treated as zero. Candidate evaluation runs only in the backend, in passes capped at five symbols, with at most two screening passes active at once; generated result pages are sorted and cached after evaluation completes. Sessions expire after 45 minutes and are bounded in server memory. SEC enrichment is requested only when selected filters need SEC-derived metrics; the full directory is never bulk-requested for Company Facts. Reported annual results are compared only when both years have valid comparable values; MarketPilot does not fabricate missing financial metrics.

## Watchlist persistence

The Watchlist page and company-star controls use `src/services/watchlistService.js` as the persistence boundary. It validates and normalizes browser `localStorage` records, deduplicates by ticker, and emits a shared update event so Stock Analysis, Stock Universe, search suggestions, and navigation counts stay synchronized. Corrupt browser data is discarded safely; provider failures do not remove saved records.

When account persistence is introduced, replace the service implementation behind the same `getWatchlist`, `addToWatchlist`, `removeFromWatchlist`, `toggleWatchlist`, and `subscribe` interface with authenticated backend/database storage. A future table can use `(user_id, symbol)` as its unique key with `company_name`, `exchange`, and `added_at`; this phase does not add authentication or a database.

## Stock Analysis profile persistence

Stock Analysis view profiles use `src/services/stockAnalysisProfileService.js` as their persistence boundary. Versioned profile records are validated and recovered from browser `localStorage`; Stock Analysis and Settings use the service API rather than accessing storage directly. For future account persistence, retain this service interface and replace its storage adapter with authenticated per-user backend/database storage. Profiles only control presentation and request selection; they do not change providers, financial calculations, or analysis rules.

## Paper Trading

Paper Trading is a MarketPilot-only simulation. [paperTradingService.js](/workspaces/marketpilot/src/services/paperTradingService.js) owns versioned browser persistence for simulations, virtual cash, immutable paper trades, positions, and snapshots. It uses the existing latest-quote service for simulated execution prices and never calls Alpaca order/account/position endpoints. Every order is labeled simulated and no real money or brokerage account is involved. Simulations are isolated, and `DRAFT`, `ACTIVE`, and `ENDED` lifecycle rules are enforced by the service boundary.
