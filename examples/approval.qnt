module Approval {
  var invoice: { total: int, limit: int }
  var rates: { premium: int, standard: int }
  var rush: bool
  var approved: bool
  var credit: int
  var manual: bool

  val withinLimit = invoice.total <= invoice.limit
  action init = all {
    invoice' = { total: 0, limit: 20 },
    rates' = { premium: 24, standard: 16 },
    rush' = false, approved' = false, credit' = 1, manual' = false,
  }
  action review(priority: bool): bool = all {
    not(approved), invoice.total == 0,
    approved' = credit > 0, rush' = priority,
    invoice' = invoice, rates' = rates, credit' = credit, manual' = manual,
  }
  action expedite = review(true)
  action regular = review(false)
  action charge = all {
    approved, credit > 0 or manual,
    invoice' = invoice.with("total", if (rush) rates.premium else rates.standard),
    rates' = rates, rush' = false, approved' = false,
    credit' = 0, manual' = manual,
  }
  action step = any { expedite, regular, charge }
}
