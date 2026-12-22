module DispatchChecks {
  type Checklist = {
    paid: bool, packed: bool, weighed: bool, sealed: bool, labeled: bool,
    insured: bool, routed: bool, scanned: bool, signed: bool, cleared: bool
  }
  var checks: Checklist
  var damaged: bool
  var recalled: bool
  var phase: str
  var hour: int

  pure def inspect(missing: int): Checklist = {
    paid: missing != 1, packed: missing != 2, weighed: missing != 3,
    sealed: missing != 4, labeled: missing != 5, insured: missing != 6,
    routed: missing != 7, scanned: missing != 8, signed: missing != 9,
    cleared: missing != 10
  }
  val ready = checks == inspect(0)
  val safe = phase != "Sent" or (ready and not(damaged) and not(recalled))
  action init = all {
    phase' = "Start", checks' = inspect(0), damaged' = false, recalled' = false, hour' = 0,
  }
  action pack = all {
    phase == "Start",
    {
      nondet missing = Set(0,1,2,3,4,5,6,7,8,9,10).oneOf()
      checks' = inspect(missing)
    },
    phase' = "Ready", damaged' = false, recalled' = false, hour' = 0,
  }
  action delay = all {
    phase == "Ready", ready, not(damaged), not(recalled), hour < 18,
    phase' = phase, checks' = checks, hour' = hour + 1,
    damaged' = false, recalled' = false,
  }
  action damage = all {
    phase == "Ready", ready, not(damaged), not(recalled),
    phase' = phase, checks' = checks, hour' = hour,
    damaged' = true, recalled' = false,
  }
  action recall = all {
    phase == "Ready", ready, not(damaged), not(recalled),
    phase' = phase, checks' = checks, hour' = hour,
    damaged' = false, recalled' = true,
  }
  action dispatch = all {
    phase == "Ready", phase' = "Sent", checks' = checks, hour' = hour,
    damaged' = damaged, recalled' = recalled,
  }
  action step = any { pack, delay, damage, recall, dispatch }
}
