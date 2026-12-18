# On-Chain Trade Explainer

**Live Demo:** [https://onchain-trade-explainer.vercel.app](https://onchain-trade-explainer.vercel.app)

Paste a [CoW Protocol](https://cow.fi) **order UID** or a **settlement transaction hash** and read the trade in plain English.

The app tells you what was swapped, whether the batch beat the signed limit, by how many tokens and what percent, which fees were charged, and how the batch auction kept the swap out of the public mempool. It runs against the public CoW order book. No API key, no wallet, no archive node.

Ethereum Mainnet, Gnosis Chain, Arbitrum One, and Base are supported. One-click examples under the search bar are real mainnet settlements.

## Live on-chain trades

The home page has a **Live On-Chain Activity** feed for the network selected in the search bar. **All networks** shows Ethereum. Each row is a fill that just settled: the pair and amounts, how long ago, whether it was a single order or part of a larger batch, and a shortened settlement hash. Click a row and the page explains that order in plain English. The address bar becomes `/?network=mainnet&q=0x…`, so the explanation is shareable.

`GET /api/live-trades?network=mainnet` builds the feed. The CoW trades API cannot list recent fills without an owner or an order UID, so the route reads `Trade` logs from the settlement contract [`0x9008D19f58AAbD9eD0D60971565AA8510560ab41`](https://etherscan.io/address/0x9008D19f58AAbD9eD0D60971565AA8510560ab41) through public JSON-RPC endpoints. No API key and no archive node. It keeps the 12 most recent fills (pass `limit` from 8 to 15), resolves token symbols the same way the explainer does, and asks the public order book `GET /api/v1/transactions/{txHash}/orders` for the signed limit so it can show surplus. If the order book has not indexed a settlement yet, the row still shows the on-chain amounts and leaves surplus empty.

Results stay in an in-process cache for about 20 seconds, and the response sends `cache-control: public, max-age=15, s-maxage=20`, so a burst of refreshes does not hammer public RPCs. Order-book calls are paced under that API's 10 requests per second. Clicking a row reuses the order from that read instead of starting another burst. The page can refresh the feed every 30 seconds, or you can refresh it by hand. Friendly network names work here too: `ethereum`, `gnosis`, `arbitrum`, `base`. `RPC_URL_*` overrides are tried before the built-in endpoints. A failed refresh keeps the last good payload for a few minutes instead of blanking the feed.

## Why intent-based execution matters

On an automated market maker, the trader broadcasts a swap. That transaction sits in the public mempool, and anyone can sandwich it between two of their own trades.

CoW Protocol flips the order of operations. The trader signs an *intent*: a limit on what they will sell and what they must receive. Solvers compete off-chain to clear a batch of those intents, and only the winning solution is submitted. The trader never broadcasts the swap. Uniform clearing prices mean every order in the batch gets the same price for a pair, and a solver cannot fill an order worse than its limit. Anything better than the limit is **surplus** — price improvement the trader keeps (minus any protocol or partner fee taken out of it).

That surplus is the number this app exists to make obvious. A raw order-book payload is a pile of integers in wei. A trader wants to know whether 0.25 WETH actually cleared above the limit, and by how much.

## What you can do with it

**Traders.** After a fill, paste the order UID from your wallet or from [CoW Explorer](https://explorer.cow.fi) and check three things: the execution price against the limit, the execution price against the quote you were shown, and whether a partner fee was taken. The badges at the top are the short version. The sections underneath show the working.

**Analysts.** Paste a settlement hash instead of an order. The page lists every user order in that transaction, the auction id, how many solvers bid, and which solver won. That is the batch. It is the difference between "this address swapped" and "this address was cleared together with these other intents."

**Developers.** The deterministic explainer is a pure function of the order, its trades, and token decimals. Unit tests lock the surplus math. `GET /api/trade` returns the same JSON the page renders, including the unmodified order-book payload in a collapsible inspector. `GET /api/live-trades` returns the latest settled fills for one network. `POST /api/explain` optionally asks a model to narrate those figures. Shareable links are just `?network=mainnet&q=0x…`.

## How to use it

1. Open the app (`npm run dev`, or the [live demo](https://onchain-trade-explainer.vercel.app)).
2. Choose a network, or leave **All networks** selected and the app will look on Ethereum, Gnosis, Arbitrum, and Base.
3. Paste one of the two inputs below, or click an example. Examples are pinned mainnet trades, so they keep resolving.
4. Or click a row in **Live On-Chain Activity**. The page explains that order and updates the URL to `/?network=mainnet&q=0x…`.
5. Read the headline, the surplus stat, and the four sections: what was traded, execution versus the limit, fees and gas, batch auction and MEV.
6. Open **Raw order book JSON** if you want the API payload the explanation was built from.
7. Copy the link. It looks like `/?network=mainnet&q=0x…` and reloads the same explanation.

### Supported inputs

| Input | Shape | Example of what you paste |
| --- | --- | --- |
| Order UID | `0x` + 112 hex characters (56 bytes: digest, owner, expiry) | The id of a single order |
| Settlement transaction hash | `0x` + 64 hex characters (32 bytes) | The transaction a solver submitted |
| Address | `0x` + 40 hex characters | Rejected, with a hint. An address is not an order. |

The `0x` prefix is optional. Whitespace and case are ignored. Friendly network names work in the query string as well as the API slugs: `ethereum`, `gnosis` / `gc`, `arbitrum` / `arb1`, `base`, or the chain id (`1`, `100`, `42161`, `8453`). `auto` searches all four.

### One-click examples

These four trades were read from the live Ethereum mainnet order book on 18 Dec 2026. `npm run verify:live` re-fetches them and checks the surplus figures still match.

| Chip | Kind | What it shows |
| --- | --- | --- |
| Sell 0.25 WETH → USDT | Order UID | Fill-or-kill ETH-flow sell. Positive surplus versus the limit, slightly under the quote. |
| Buy 1 WETH with USDC | Order UID | Exact buy. Surplus is USDC *saved*. The order carries an Aave debt-swap hook. |
| Sell 43,000 USDT → USDC | Order UID | Stablecoin market order. A few basis points of surplus is the whole price story. |
| Batch · 2 USDC → USDT orders | Settlement hash | Two user orders cleared in one solver transaction. |

### Optional AI deep-dive

The numbers never come from a model. **Write AI deep-dive** calls `POST /api/explain`, which recomputes the report on the server and, if a key is configured, asks the model to write three paragraphs using only those figures.

- Set `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` in `.env.local`. If both are set, OpenAI is used.
- With neither key, the button returns a notice and the deterministic explanation stays as it is. The page says so, instead of pretending a model ran.
- A failed model call does not change the stats.

## Architecture and data flow

```mermaid
flowchart TD
  user[Browser] --> page[Server page]
  user --> tradeApi["GET /api/trade"]
  user --> explainApi["POST /api/explain"]
  user --> liveApi["GET /api/live-trades"]
  page --> report[Report builder]
  tradeApi --> report
  explainApi --> report
  liveApi --> logs[Settlement Trade logs]
  logs --> rpc[Public chain RPC]
  liveApi --> cow[CoW order book API]
  liveApi --> tokens[Token resolver]
  report --> detect[Input detection]
  report --> cow
  report --> tokens[Token resolver]
  tokens --> known[Known token list]
  tokens --> lists[CoW and Uniswap token lists]
  tokens --> rpc[Public chain RPC]
  report --> engine[Deterministic explainer]
  explainApi --> llm[OpenAI or Anthropic]
  llm --> user
  engine --> user
```

The browser never talks to CoW, an RPC, or a model directly. Both the first paint (the server page) and later searches (`GET /api/trade`) go through the same `buildReport` function.

### Modules

| Module | Responsibility |
| --- | --- |
| `src/lib/detect.ts` | Classify an order UID, a tx hash, an address, or invalid input. |
| `src/lib/cow/client.ts` | Order book reads: order by UID, orders by settlement, trades, solver competition. |
| `src/lib/tokens/` | Symbol and decimals. Known tokens first, then the CoW and Uniswap lists, then `symbol()` / `decimals()` / `name()` on a public RPC. |
| `src/lib/explain/math.ts` | Surplus versus the limit, quote delta, and fill ratio. Integer division, same truncation as the settlement contract. |
| `src/lib/explain/engine.ts` | Turn a normalized order into the headline, badges, stats, and prose. No network calls. |
| `src/lib/report.ts` | Wire detection, fetching, token resolution, and the engine into one JSON report. |
| `src/lib/ai.ts` | Optional narration. Returns a clear "no key" result when nothing is configured. |
| `src/lib/live/` | Recent settlement `Trade` logs, decoded and enriched into the live feed. |
| `src/app/api/trade/route.ts` | `GET /api/trade?network=&q=` |
| `src/app/api/live-trades/route.ts` | `GET /api/live-trades?network=&limit=` |
| `src/app/api/explain/route.ts` | `GET` reports whether a model is configured. `POST` writes the narrative. |

### How a number is produced

For a **sell** order, surplus is buy token the trader received beyond the limit, on the filled size:

```text
requiredBuy = buyAmount * executedSellAmount / sellAmount
surplus     = executedBuyAmount - requiredBuy
```

For a **buy** order, surplus is sell token the trader did *not* have to pay:

```text
allowedSell = sellAmount * executedBuyAmount / buyAmount
surplus     = allowedSell - executedSellAmount
```

Division truncates toward zero. The percent is `surplus / reference`, rounded half up to two decimals. A positive surplus is price improvement. The quote is a different reference: the price the solver offered when the order was created, before slippage was applied. Beating the limit and missing the quote can both be true, and the page says both.

Fees are reported the way the API reports them, not reconstructed. `executedFee` is the execution fee in the fee token. `executedProtocolFees` on each trade is the itemized protocol and partner fee. The signed `feeAmount` is the legacy field and is usually zero. The page does not claim those fees were added on top of the received amount; it lists what the order book says was charged, next to what it says was filled.

If a token is not in the known list or either token list, and the RPC calls fail, amounts fall back to 18 decimals and the explanation says the decimals are unverified. Raw integer amounts are always in the JSON inspector, so a guessed decimal cannot hide the underlying figure.

### Networks

| UI name | API slug | Chain id | Block explorer |
| --- | --- | --- | --- |
| Ethereum | `mainnet` | 1 | etherscan.io |
| Gnosis Chain | `xdai` | 100 | gnosisscan.io |
| Arbitrum One | `arbitrum_one` | 42161 | arbiscan.io |
| Base | `base` | 8453 | basescan.org |

Order book base URL: `https://api.cow.fi/{slug}/api/v1`. Solver competition: `https://api.cow.fi/{slug}/api/v2/solver_competition/by_tx_hash/{tx}`.

## Local development

Requirements: Node.js 22 (the app is developed on Node 22), npm.

```bash
git clone https://github.com/yipyipperton/onchain-trade-explainer.git
cd onchain-trade-explainer
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `.env.local` can stay empty. The deterministic explainer does not read it.

Useful scripts:

| Script | What it does |
| --- | --- |
| `npm run dev` | Next.js dev server |
| `npm test` | Unit tests (no network) |
| `npm run verify:live` | Re-fetches the pinned mainnet trades and reads USDT metadata from a public RPC |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Production build |
| `npm start` | Serve the production build |

## Environment variables

Copy `.env.example` to `.env.local`. Every variable is optional.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | Enables the AI deep-dive via OpenAI. Preferred when both keys are set. |
| `OPENAI_MODEL` | Defaults to `gpt-4o-mini`. |
| `ANTHROPIC_API_KEY` | Enables the AI deep-dive via Anthropic when OpenAI is not set. |
| `ANTHROPIC_MODEL` | Defaults to `claude-3-5-haiku-latest`. |
| `RPC_URL_MAINNET` | Overrides the public Ethereum RPC. Tried before the built-in endpoints. |
| `RPC_URL_XDAI` | Gnosis Chain RPC override. |
| `RPC_URL_ARBITRUM_ONE` | Arbitrum One RPC override. |
| `RPC_URL_BASE` | Base RPC override. |

Do not commit `.env.local`. It is gitignored. `.env.example` is the committed template and contains no secrets.

Built-in RPCs, used in order when the override is empty:

- Ethereum: `https://ethereum-rpc.publicnode.com`, `https://1rpc.io/eth`
- Gnosis: `https://rpc.gnosischain.com`, `https://gnosis-rpc.publicnode.com`
- Arbitrum: `https://arb1.arbitrum.io/rpc`, `https://arbitrum-one-rpc.publicnode.com`
- Base: `https://mainnet.base.org`, `https://base-rpc.publicnode.com`

## Testing

Unit tests cover input detection, amount and price formatting, surplus and quote math, app-data parsing, ABI string decoding, settlement `Trade` log decoding, the live-trades request parser, and the deterministic explainer against the real WETH/USDT and USDC/WETH figures.

```bash
npm test
npm run verify:live
```

`verify:live` needs outbound network access. It checks:

- the version endpoint on all four networks
- the four pinned examples, including auto-detection of the batch settlement
- that the WETH sell still shows 7.108693 USDT of surplus (1.94%) and the WETH buy still shows 0.85%
- an `eth_call` for USDT `symbol()` and `decimals()` on Ethereum
- a 404 for an order UID that does not exist

## Deployment

The app is a standard Next.js App Router project and deploys on Vercel with no extra build step.

1. Import the GitHub repository in Vercel. Framework preset: Next.js. Root directory: the repo root.
2. Leave the environment variables empty for the deterministic explainer, or set `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` (and RPC overrides if a public endpoint is blocked from the region).
3. Deploy. `npm run build` is the build command Vercel infers from `package.json`.

No database, no cron, no private RPC. The page and `GET /api/trade` are uncached (`cache-control: no-store`, and the page is dynamic) so a shared link always re-reads the order book. `GET /api/live-trades` is the exception: it keeps an in-process cache for about 20 seconds and sends a short `cache-control` header so public RPCs are not queried on every poll.

## Limitations

- The public order book is the source of truth for an explanation. If CoW has not indexed a settlement yet, the app cannot explain it. The live feed can still list that fill from the settlement log, without a surplus figure, until the order book catches up.
- The live feed depends on public `eth_getLogs`. A rate-limited endpoint is skipped for the next one. If every endpoint fails, the feed shows the last cached read or an error. The explainer itself still works.
- Solver competition data is best-effort. Older or fast-path settlements sometimes have no `v2` record, and the MEV section says so.
- Token decimals that survive neither a token list nor an RPC are assumed to be 18, and the explanation says they are unverified.
- The model is instructed not to invent figures. Treat the narrative as prose over the stats, and the stats as the figures.
- This is not financial advice, and it is not an execution venue. It explains fills that already happened.

## License

The repository does not currently add a license file. All order-book data belongs to its publishers. CoW Protocol, Ethereum, Gnosis, Arbitrum, and Base names are used only to identify the networks the app reads.
