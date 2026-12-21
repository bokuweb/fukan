module Audit {
  import Orders as Order from "./orders"
  import Stock as Items from "./lib/stock"

  invariant enoughStock = Items::available >= 0
  invariant accounted = Items::total + Order::pending == 100
  invariant validOrder = Order::withinBudget and enoughStock
}
