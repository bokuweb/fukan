module Invoices {
  var subtotal: int
  var rush: bool
  var fee: int
  var total: int
  var attempts: int

  val safeInvoice = total <= 20 and attempts <= 1
  action init = all {
    subtotal' = 0, rush' = false, fee' = 6, total' = 0, attempts' = 0,
  }
  action quote(amount: int): bool = all {
    subtotal == 0, attempts == 0,
    subtotal' = amount, rush' = true, fee' = fee,
    total' = total, attempts' = attempts,
  }
  action smallCart = quote(16)
  action largeCart = quote(19)
  action charge = all {
    subtotal > 0, attempts == 0,
    total' = if (rush) subtotal + fee else subtotal,
    attempts' = attempts + 1, subtotal' = subtotal, rush' = rush, fee' = fee,
  }
  action retry = all {
    subtotal == 0, attempts == 0,
    attempts' = attempts + 2, total' = total,
    subtotal' = subtotal, rush' = rush, fee' = fee,
  }
  action step = any { smallCart, largeCart, charge, retry }
}
