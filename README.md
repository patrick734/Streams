# Streams ($STREAM)

Payment streams on **Elysium mainnet** (chain 99901). Put a payment in once and it unlocks second by second until the
end date; the recipient withdraws whatever has unlocked, whenever they like. For salaries and contributor pay, grants
paid out over months, team vesting and subscriptions, in HYPE or any token.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Streams`, `StreamFeeVault`, tests (incl. a fuzz test that the amounts always add up), deploy and verify scripts |
| `web/` | Next.js site: start a stream or a payroll batch, my streams (incoming / outgoing), latest streams, a live page per stream, docs |
| `brand/` | Token image, X profile picture and banner |

## The contracts

- **Streams** holds each stream's full amount from the start. `create(token, recipient, amount, start, cliff, end, cancelable)`
  takes the deposit (HYPE as value, or a token via approval) plus a flat HYPE fee; `start` 0 means now and `cliff` 0
  means none. `createBatch` gives up to 100 recipients the same schedule in one transaction (payroll).
  The amount unlocks in a straight line from `start` to `end`; before the cliff nothing does, then everything accrued
  since `start` unlocks at once.
  - `withdraw(id, amount)` pays the recipient what has unlocked (amount 0 = all of it). Anyone may call it; it always
    goes to the recipient.
  - `cancel(id)` (sender, cancellable streams only) returns what hasn't unlocked; the recipient keeps the rest and can
    still withdraw it. `renounce(id)` makes a stream uncancellable for good.
  - `transfer(id, to)` (recipient) hands the stream, including anything not yet withdrawn, to another wallet.
  - Fee-on-transfer tokens are refused, so the recipient gets exactly the amount streamed. Address 0 means HYPE.
    Streams run for at most 10 years.
- **StreamFeeVault** collects the fee per new stream (default 0.02 HYPE, capped at 1); anyone can send it to the
  treasury. Withdrawing, cancelling and handing over are free.

The owner can change the fee within its cap and the vault's treasury, nothing else.

## The site

Everything is read straight from the contract in the browser: no server storage or API keys needed. `/stream/<id>` is
the shareable page for a stream, with a live counter of what has unlocked.

## Tests

```bash
cd contracts && npm install && forge test        # 11 tests incl. a fuzz test
cd ../web && npm install && npm run typecheck && npm run build
```

The site was also tested end to end on a local chain: a token stream withdrawn after six hours and then cancelled by
the sender (half came back, the recipient kept and withdrew the rest), a two-person HYPE payroll with a 7-day cliff,
handing a stream to another wallet, making a stream uncancellable, and a withdrawal pushed by a third wallet to the
recipient.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `STREAM_FEE` (wei).
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <streams>`.
3. **Fill in `web/src/config/site.ts`** (`streams`, `feeVault`) and put the site on Vercel (root `web`).
4. **After $STREAM launches**: set `addresses.token`.
