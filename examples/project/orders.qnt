module Orders {
  import Stock as Items from "./lib/stock"
  import Pricing as Rate from "./lib/pricing"

  var pending: int
  val cost = Rate::amount(Items::reserved)

  action dispatch = all {
    Items::reserved > 0,
    pending' = pending + Items::reserved,
    Items::reserved' = 0,
  }

  invariant withinBudget = cost <= Rate::budget
}
