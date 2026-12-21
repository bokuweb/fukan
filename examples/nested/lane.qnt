module Lane {
  const limit: int
  import Counter(cap = limit).* from "./counter"
  action open = init
  action accept = add
  action idle = hold
  val loadCount = count
  invariant withinLimit = safe
}
