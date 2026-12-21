module Pricing {
  var price: int
  pure val budget = 500

  def amount(units: int): int = units * price
}
