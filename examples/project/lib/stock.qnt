module Stock {
  var available: int
  var reserved: int

  val total = available + reserved

  action reserve = all {
    available > 0,
    available' = available - 1,
    reserved' = reserved + 1,
  }
}
