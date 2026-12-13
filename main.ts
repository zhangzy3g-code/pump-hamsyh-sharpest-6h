// Pump.fun paper sprint entry: sharpest 6h trader.
//
// Ranking is net paper PnL over a six-hour forward replay, but only
// among bots that clear the breadth bar (a round trip of at least
// 0.01 SOL on 20 or more distinct coins, drawdown at most 50%).
// With five position slots and 10 SOL of paper capital, the binding
// constraint is turnover, not position size. This bot therefore
// rotates small fixed-size trades through fresh launches:
//
//   * buy 0.02 SOL of a mint at most 15 slots after creation, only
//     when the per-order cap (1% of real reserve) already permits
//     that size, so every fill is comfortably above the 0.01 SOL
//     round-trip floor;
//   * skip launches bundled by non-creator buyers in the create
//     slot, launches whose creator bought more than 2.5 SOL up
//     front, launches whose creator has already sold, and anything
//     already trading above 3x its creation price;
//   * sell the whole position on +15% profit, -12% loss, a creator
//     sell, or 15 slots after the buy decision, whichever is first;
//   * never add, never rebuy a mint, never retry a refused buy.
//
// If the tape is thin and fewer than 20 buys have gone out after
// 36,000 slots, the bundled-launch filter relaxes to allow up to
// three create-slot buyers: clearing the breadth bar late beats
// staying selective and ranking below every qualified entry.
// Marks use curve reserves net of the 125 bps curve fees, slippage
// tolerance is wide so two-slot latency cannot strand a position,
// and there is no clock or randomness, so identical tapes produce
// identical orders. A refused or failed buy is never retried: fresh
// launches are plentiful, and every retry would burn a transaction
// fee for a mint whose best entry window has already passed.

import {
  BPS,
  LAMPORTS_PER_SOL,
  runBot,
  type OrderInput,
  type Pubkey,
} from './vendor/makefun-bot.ts';

const STAKE = (LAMPORTS_PER_SOL * 2n) / 100n; // 0.02 SOL per trade
const FRESH_SLOTS = 15;
const HOLD_SLOTS = 15;
const DEV_BUY_LIMIT = (LAMPORTS_PER_SOL * 5n) / 2n; // 2.5 SOL
const MAX_RUNUP = 3n;
const TAKE_PROFIT_BPS = 1_500n;
const STOP_LOSS_BPS = 1_200n;
const CURVE_FEE_BPS = 125n;
const SLIPPAGE_BPS = 10_000;
const RELAX_AFTER_SLOTS = 36_000;
const RELAXED_BUNDLED = 3;
const BREADTH_TARGET = 20;

interface MintInfo {
  creator: Pubkey;
  createdSlot: number;
  quote0: bigint;
  tokens0: bigint;
  bundled: Set<Pubkey>;
  devBought: bigint;
  devSold: boolean;
  done: boolean;
}

const mints = new Map<Pubkey, MintInfo>();
const candidates = new Set<Pubkey>();
const entrySlot = new Map<Pubkey, number>();
const selling = new Set<Pubkey>();
let firstSlot: number | null = null;
let buysPlaced = 0;

// What selling `tokens` returns against these reserves, fees removed.
function exitValue(tokens: bigint, quote: bigint, supply: bigint): bigint {
  if (tokens <= 0n || supply <= 0n) return 0n;
  const gross = (tokens * quote) / (supply + tokens);
  const fee = (gross * CURVE_FEE_BPS + BPS - 1n) / BPS;
  return gross - fee;
}

await runBot({
  onBatch(state, batch) {
    if (firstSlot === null) firstSlot = batch.slot;
    const caps = state.hello.caps;
    const txFee = state.txFeeLamports();
    const orders: OrderInput[] = [];
    const room = () => caps.max_orders_per_batch - orders.length;

    for (const event of batch.events) {
      if (event.event === 'CreateEvent') {
        if (!mints.has(event.mint)) {
          mints.set(event.mint, {
            creator: event.creator,
            createdSlot: event.slot,
            quote0: BigInt(event.virtual_quote_reserves),
            tokens0: BigInt(event.virtual_token_reserves),
            bundled: new Set(),
            devBought: 0n,
            devSold: false,
            done: false,
          });
          candidates.add(event.mint);
        }
      } else if (event.event === 'TradeEvent') {
        const info = mints.get(event.mint);
        if (!info) continue;
        if (event.user === info.creator) {
          if (!event.is_buy) info.devSold = true;
          else if (event.slot === info.createdSlot) {
            info.devBought += BigInt(event.sol_amount);
          }
        } else if (event.is_buy && event.slot === info.createdSlot) {
          info.bundled.add(event.user);
        }
      } else {
        const info = mints.get(event.mint);
        if (info) info.done = true;
        candidates.delete(event.mint);
      }
    }

    for (const fill of batch.fills) {
      if (fill.side === 'sell') {
        selling.delete(fill.mint);
        if (fill.status === 'filled') entrySlot.delete(fill.mint);
      } else if (fill.status !== 'filled') {
        entrySlot.delete(fill.mint);
        const info = mints.get(fill.mint);
        if (info) info.done = true;
      }
    }

    // Exits first, so a freed slot can be recycled in this batch.
    for (const [mint, position] of state.positions) {
      if (room() <= 0) break;
      if (selling.has(mint)) continue;
      const curve = state.curves.get(mint);
      if (!curve || curve.complete) continue;
      const info = mints.get(mint);
      const mark = exitValue(
        position.token_amount,
        curve.virtual_quote_reserves,
        curve.virtual_token_reserves,
      );
      const cost = position.cost_lamports;
      const bought = entrySlot.get(mint);
      const takeProfit = cost > 0n && mark * BPS >= cost * (BPS + TAKE_PROFIT_BPS);
      const stopLoss = cost > 0n && mark * BPS <= cost * (BPS - STOP_LOSS_BPS);
      const timedOut = bought !== undefined && batch.slot - bought >= HOLD_SLOTS;
      if (!takeProfit && !stopLoss && !timedOut && !(info && info.devSold)) continue;
      selling.add(mint);
      if (info) info.done = true;
      candidates.delete(mint);
      orders.push({
        side: 'sell',
        mint,
        token_amount: position.token_amount,
        max_slippage_bps: SLIPPAGE_BPS,
      });
    }

    let cash = state.freeCashLamports();
    let slotsFree = caps.max_open_positions - state.committedPositionCount();
    const relaxed =
      batch.slot - (firstSlot ?? batch.slot) > RELAX_AFTER_SLOTS &&
      buysPlaced < BREADTH_TARGET;
    const bundledAllowed = relaxed ? RELAXED_BUNDLED : 0;

    for (const mint of [...candidates]) {
      const info = mints.get(mint);
      if (!info || info.done) {
        candidates.delete(mint);
        continue;
      }
      if (batch.slot - info.createdSlot > FRESH_SLOTS) {
        info.done = true;
        candidates.delete(mint);
        continue;
      }
      if (room() <= 0 || slotsFree <= 0) break;
      if (info.devSold || info.bundled.size > bundledAllowed || info.devBought > DEV_BUY_LIMIT) {
        info.done = true;
        candidates.delete(mint);
        continue;
      }
      const curve = state.curves.get(mint);
      if (!curve || curve.complete) continue;
      // quote/supply <= MAX_RUNUP * quote0/tokens0, in integers.
      const tooHot =
        info.quote0 > 0n &&
        info.tokens0 > 0n &&
        curve.virtual_quote_reserves * info.tokens0 >
          MAX_RUNUP * info.quote0 * curve.virtual_token_reserves;
      if (tooHot) continue;
      if (state.maxBuyLamports(mint) < STAKE) continue;
      if (cash < STAKE + txFee) continue;

      info.done = true;
      candidates.delete(mint);
      buysPlaced += 1;
      entrySlot.set(mint, batch.slot);
      orders.push({
        side: 'buy',
        mint,
        quote_lamports: STAKE,
        max_slippage_bps: SLIPPAGE_BPS,
      });
      cash -= STAKE + txFee;
      slotsFree -= 1;
    }

    return orders;
  },
});
