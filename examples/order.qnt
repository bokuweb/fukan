module order {
  var command: str
  var observation: { status: str, paid: bool, shipped: bool }
  var attempts: int

  action update(cmd: str, status: str, paid: bool, shipped: bool, count: int): bool = all {
    command' = cmd,
    observation' = { status: status, paid: paid, shipped: shipped },
    attempts' = count,
  }
  action init = update("start", "Created", false, false, 0)
  action step = any {
    all { observation.status == "Created", update("pay", "Declined", false, false, 1) },
    all { observation.status == "Declined", update("retry", "Paid", true, false, 2) },
    all { observation.status == "Paid", update("pack", "Packed", true, false, 2) },
    all { observation.status == "Packed", update("ship", "In transit", true, true, 2) },
    all { observation.status == "In transit", update("deliver", "Delivered", true, true, 2) },
  }
}
