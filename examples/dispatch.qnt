module dispatch {
  var command: str
  var observation: { status: str, fee: int, eta: int }

  action move(cmd: str, status: str, fee: int, eta: int): bool = all {
    command' = cmd,
    observation' = { status: status, fee: fee, eta: eta },
  }

  action init = move("start", "Ordered", 0, 0)
  action step = any {
    all { observation.status == "Ordered", move("confirm", "Confirmed", 0, 0) },
    all { observation.status == "Confirmed", move("pack", "Packed", 0, 0) },
    all { observation.status == "Packed", move("express", "Priority", 18, 1) },
    all { observation.status == "Packed", move("standard", "Economy", 5, 4) },
    all { observation.status == "Priority", move("fly", "At depot", 18, 1) },
    all { observation.status == "Economy", move("drive", "At depot", 5, 4) },
    all { observation.status == "At depot", move("dispatch", "At door", observation.fee, 0) },
    all { observation.status == "At door", move("deliver", "Delivered", observation.fee, 0) },
    all { observation.status == "At door", move("retry", "Rescheduled", observation.fee + 3, 1) },
    all { observation.status == "Rescheduled", move("dispatch", "At door", observation.fee, 0) },
  }
}
