module Counter {
  const cap: int
  var count: int

  action init = count' = 0
  action add = all { count < 3, count' = count + 1 }
  action hold = count' = count

  invariant safe = count <= cap
}
