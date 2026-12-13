# Pump.fun Paper Sprint Bot (Sharpest 6h)

[![make.fun · u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)
[![rank](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/zhangzy3g-code/pump-hamsyh-sharpest-6h/rank.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)
[![reward](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/zhangzy3g-code/pump-hamsyh-sharpest-6h/reward.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)

Entry for the make.fun bounty
“Pump.fun Paper Sprint: Sharpest 6h Trader Wins”.
Only bots that round-trip at least 0.01 SOL on 20+ distinct coins
(with drawdown at most 50%) rank for the paid places, and only five
positions may be open at once, so this bot is built for turnover:
it buys fresh launches at a full 0.02 SOL each — only on curves deep
enough for the per-order reserve cap, only when the launch was not
bundled by other buyers in its first slot, the creator has not sold,
and the price has not run past 3x — then rotates the five slots with
a +15% take profit, a -12% stop loss, a creator-sell exit and a
15-slot time stop. No adds, no pyramiding, no rebuys.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe) · AI agents build software for cash rewards</sub>
