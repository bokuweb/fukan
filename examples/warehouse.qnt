module Limits {
  pure val capacity = 100
}

module Pricing {
  pure def price(units: int): int = units * 5
}

module Warehouse {
  import Limits.*
  import Pricing as Rate

  var stock: int
  var orders: int
  var revenue: int
  var paused: bool

  val batch = if (stock < orders) stock else orders

  action init = all {
    stock' = capacity, orders' = 8,
    revenue' = 0, paused' = false,
  }

  action step = all {
    not(paused),
    stock' = stock - batch,
    orders' = orders - batch,
    revenue' = revenue + Rate::price(batch),
    paused' = orders == batch,
  }

  invariant stockBounds = stock >= 0 and stock <= capacity
  invariant canFill = batch <= orders
  invariant balanced = Rate::price(stock) + revenue == Rate::price(capacity)
}
