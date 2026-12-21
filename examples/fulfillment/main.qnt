module Fulfillment {
  import Inventory.* from "./lib/inventory"
  import Shipping.* from "./lib/shipping"

  var command: str

  action init = all {
    onHand' = 2,
    reserved' = 0,
    command' = "start",
  }

  action reserve = all {
    available > 0,
    onHand' = onHand,
    reserved' = reserved + 1,
    command' = "reserve",
  }

  action ship = all {
    reserved > 0,
    canDispatch(onHand, 1),
    onHand' = onHand - 1,
    reserved' = reserved - 1,
    command' = "ship",
  }

  action express = all {
    canDispatch(onHand, expressBatch),
    onHand' = onHand - expressBatch,
    reserved' = reserved,
    command' = "express",
  }

  action step = any { reserve, ship, express }

  invariant stockSafe = available >= 0
}
