# Design: a separate pricing service

The shop is one program with one database. Three people use its API from their own scripts.

1. Move price calculation into a new service, `pricing`, with its own deploys.
2. The shop calls `pricing` over HTTP for every item on the order page.
3. `pricing` writes the final price straight into the shop's `orders` table. The shop goes on writing the other columns.
4. `GET /orders/{id}` moves to `pricing`, and `total` becomes `{amount, currency}` instead of a number.
5. Both services use the same database login.

Why: services are easier to scale. Today the shop handles about 40 orders a day, and the order page answers in 80 ms.
