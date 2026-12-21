module Queues {
  import Lane(limit = 1) as East from "./lane"
  import Lane(limit = 2) as West from "./lane"
  var command: str
  action init = all { East::open, West::open, command' = "start" }
  val room = East::loadCount + West::loadCount < 2
  action east = all { room, East::accept, West::idle, command' = "east" }
  action west = all { room, East::idle, West::accept, command' = "west" }
  action step = any { east, west }
  invariant bothSafe = East::withinLimit and West::withinLimit
}
