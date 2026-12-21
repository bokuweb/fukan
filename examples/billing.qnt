module Billing {
  var units: int
  var price: int
  var subtotal: int
  var fee: int
  var charged: int

  val withinLimit = charged <= 20
  action init = all {
    units' = 1, price' = 9, subtotal' = 0, fee' = 3, charged' = 0,
  }
  action addItem = all {
    units == 1, subtotal == 0, charged == 0,
    units' = units + 1, price' = price, subtotal' = subtotal,
    fee' = fee, charged' = charged,
  }
  action quote = all {
    subtotal == 0, charged == 0,
    subtotal' = units * price, units' = units, price' = price,
    fee' = fee, charged' = charged,
  }
  action charge = all {
    subtotal > 0,
    charged' = subtotal + fee, subtotal' = 0, fee' = 0,
    price' = price, units' = units,
  }
  action step = any { addItem, quote, charge }
}
