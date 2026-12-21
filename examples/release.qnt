module Release {
  var phase: str
  var reviews: int
  var approved: bool

  val ready = approved and reviews >= 2
  val safeRelease = phase != "Live" or ready

  action init = all { phase' = "Draft", reviews' = 0, approved' = false }
  action review = all {
    phase == "Draft", reviews < 2,
    reviews' = reviews + 1, approved' = true, phase' = phase,
  }
  action publish = all {
    phase == "Draft", approved,
    phase' = "Live", reviews' = reviews, approved' = approved,
  }
  action step = any { review, publish }
}
