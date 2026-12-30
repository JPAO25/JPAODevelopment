# Design: morning-gap rule for the paper-trading bot

**What:** at 09:31 the bot buys any stock on the list that opened more than 3% down, and sells at 10:30.

**Why:** over the last two years this won 71% of the time (1,150 trades), the best of the 40 versions we tried. Prices are the 09:31 and 10:30 closing prints. The stock list is today's.

**How:** a job starts at 09:30, reads prices from the feed, and places orders with the broker's API. Each order is 10% of the account. If an order call fails, it retries until it works.

**Position limits:** none for now; there are usually fewer than ten signals.

**Next:** if the paper results look like the backtest for two weeks, switch the account setting to live.
