module Atlas {
  var n: int
  action init = n' = 1
  action left = all { n < 16384, n' = 2 * n }
  action right = all { n < 16384, n' = 2 * n + 1 }
  action step = any { left, right }
  val allowed = n != 8191 and n != 16383
}
