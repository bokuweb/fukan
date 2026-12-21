module Frontier {
  var n: int
  action init = n' = 1
  action left = all { n < 512, n' = 2 * n }
  action right = all { n < 512, n' = 2 * n + 1 }
  action step = any { left, right }
  val belowEleven = n < 11
}
