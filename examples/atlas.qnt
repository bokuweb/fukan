module Atlas {
  var n: int
  action init = n' = 1
  action left = all { n < 65536, n' = 2 * n }
  action right = all { n < 65536, n' = 2 * n + 1 }
  action step = any { left, right }
  val allowed = n != 32767 and n != 65535
}
