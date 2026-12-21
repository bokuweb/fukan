module Shipping {
  pure val expressBatch = 2

  pure def canDispatch(stock: int, units: int): bool = stock >= units
}
