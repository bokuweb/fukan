module Inventory {
  var onHand: int
  var reserved: int

  val available = onHand - reserved
}
