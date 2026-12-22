module Atlas {
  var n: int
  action init = n' = 1
  action left = all { n < 262144, n' = 2 * n }
  action right = all { n < 262144, n' = 2 * n + 1 }
  action step = any { left, right }
  val allowed = n != 65535 and n != 131071
}
