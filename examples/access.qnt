module Access {
  var badge: bool
  var trained: bool
  var escort: bool
  var stage: str

  val permitted = stage != "Inside" or (badge and (trained or escort))

  action init = all {
    badge' = false, trained' = false, escort' = false, stage' = "Desk",
  }
  action issue(b: bool, t: bool, e: bool): bool = all {
    stage == "Desk", stage' = "Ready", badge' = b, trained' = t, escort' = e,
  }
  action guest = issue(false, false, false)
  action visitor = issue(true, false, true)
  action team = issue(true, true, true)
  action staff = issue(true, true, false)
  action badgeOnly = issue(true, false, false)
  action trainee = issue(false, true, false)
  action invited = issue(false, false, true)
  action observer = issue(false, true, true)
  action enter = all {
    stage == "Ready", stage' = "Inside",
    badge' = badge, trained' = trained, escort' = escort,
  }
  action handover = all {
    stage == "Inside", escort, trained, stage' = "Handover",
    badge' = badge, trained' = trained, escort' = escort,
  }
  action escortLeaves = all {
    (stage == "Handover" or (stage == "Inside" and not(trained))),
    escort, escort' = false, stage' = "Inside",
    badge' = badge, trained' = trained,
  }
  action step = any {
    guest, visitor, team, staff, badgeOnly, trainee, invited, observer,
    enter, handover, escortLeaves,
  }
}
