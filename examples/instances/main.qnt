module Queues {
  import Counter(cap = 1) as East from "./counter"
  import Counter(cap = 2) as West from "./counter"

  var command: str

  action init = all { East::init, West::init, command' = "start" }
  val canQueue = East::count + West::count < 2
  action east = all { canQueue, East::add, West::hold, command' = "east" }
  action west = all { canQueue, East::hold, West::add, command' = "west" }
  action step = any { east, west }

  invariant bothSafe = East::safe and West::safe
}
