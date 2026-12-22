module ReleaseWindow {
  type Gates = {
    build: bool, test: bool, lint: bool, docs: bool, review: bool, signature: bool,
    staging: bool, metrics: bool, backup: bool, rollback: bool, owner: bool, audit: bool
  }
  var gates: Gates
  var revoked: bool
  var hold: bool
  var phase: str
  var hour: int

  pure def report(skip: int): Gates = {
    build: skip != 1, test: skip != 2, lint: skip != 3, docs: skip != 4,
    review: skip != 5, signature: skip != 6, staging: skip != 7, metrics: skip != 8,
    backup: skip != 9, rollback: skip != 10, owner: skip != 11, audit: skip != 12,
  }
  val ready = gates == report(0)
  val safe = phase != "Live" or (ready and not(revoked) and not(hold))
  action init = all {
    phase' = "Start", gates' = report(0), revoked' = false, hold' = false, hour' = 0,
  }
  action prepare = all {
    phase == "Start",
    {
      nondet skip = Set(0,1,2,3,4,5,6,7,8,9,10,11,12).oneOf()
      gates' = report(skip)
    },
    phase' = "Ready", revoked' = false, hold' = false, hour' = 0,
  }
  val waiting = phase == "Ready" and ready and not(revoked) and not(hold)
  action waitHour = all {
    waiting, hour < 25,
    phase' = phase, gates' = gates, hour' = hour + 1, revoked' = false, hold' = false,
  }
  action revoke = all {
    waiting, phase' = phase, gates' = gates, hour' = hour, revoked' = true, hold' = false,
  }
  action freeze = all {
    waiting, hour >= 12,
    phase' = phase, gates' = gates, hour' = hour, revoked' = false, hold' = true,
  }
  action publish = all {
    phase == "Ready", phase' = "Live", gates' = gates, hour' = hour,
    revoked' = revoked, hold' = hold,
  }
  action step = any { prepare, waitHour, revoke, freeze, publish }
}
