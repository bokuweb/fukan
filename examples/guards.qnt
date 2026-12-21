module Dispatch {
  var stock: int
  var approved: bool
  var priority: bool
  var held: bool

  action init = all {
    stock' = 1, approved' = false, priority' = false, held' = false,
  }

  action restock = all {
    stock == 1, stock' = 2, approved' = approved,
    priority' = priority, held' = held,
  }

  action approve = all {
    not(approved), not(priority), not(held), approved' = true,
    stock' = stock, priority' = priority, held' = held,
  }

  action expedite = all {
    not(approved), not(priority), not(held), priority' = true,
    stock' = stock, approved' = approved, held' = held,
  }

  val authorized = approved or priority

  action ship = all {
    stock >= 2, authorized, not(held),
    stock' = stock - 2, approved' = approved,
    priority' = priority, held' = true,
  }

  action step = any { restock, approve, expedite, ship }
}
