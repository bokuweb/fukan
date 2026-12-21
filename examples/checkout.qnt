module checkout {
  var command: str
  var observation: { status: str, paid: bool, shipped: bool }

  action move(cmd: str, status: str, paid: bool, shipped: bool): bool = all {
    command' = cmd,
    observation' = { status: status, paid: paid, shipped: shipped },
  }

  val noRefund = observation.status != "Refunded"
  action init = move("start", "Cart", false, false)
  action step = any {
    all { observation.status == "Cart", move("pay", "Paid", true, false) },
    all { observation.status == "Cart", move("decline", "Declined", false, false) },
    all { observation.status == "Paid", move("ship", "Shipped", true, true) },
    all { observation.status == "Paid", move("refund", "Refunded", false, false) },
    all { observation.status == "Declined", move("pay", "Paid", true, false) },
    all { observation.status == "Declined", move("cancel", "Cancelled", false, false) },
  }
}
