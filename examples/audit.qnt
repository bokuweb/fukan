module Audit {
  var badge: bool
  var trained: bool
  var booked: bool
  var cleared: bool
  var insured: bool
  var onsite: bool
  var briefed: bool
  var invited: bool
  var verified: bool
  var revoked: bool
  var phase: str

  val ready = badge and trained and booked and cleared and insured and onsite and briefed and invited and verified
  val authorized = phase != "Inside" or (ready and not(revoked))

  action init = all {
    badge' = false, trained' = false, booked' = false, cleared' = false,
    insured' = false, onsite' = false, briefed' = false,
    invited' = false, verified' = false, revoked' = false, phase' = "Start",
  }
  action enroll = all {
    phase == "Start",
    {
      nondet missing = Set(0, 1, 2, 3, 4, 5, 6, 7, 8, 9).oneOf()
      all {
        badge' = missing != 1, trained' = missing != 2, booked' = missing != 3,
        cleared' = missing != 4, insured' = missing != 5, onsite' = missing != 6,
        briefed' = missing != 7, invited' = missing != 8, verified' = missing != 9,
        revoked' = false, phase' = "Waiting",
      }
    },
  }
  action keepChecks = all {
    badge' = badge, trained' = trained, booked' = booked, cleared' = cleared,
    insured' = insured, onsite' = onsite, briefed' = briefed,
    invited' = invited, verified' = verified,
  }
  action revoke = all {
    phase == "Waiting", ready, not(revoked), keepChecks,
    revoked' = true, phase' = phase,
  }
  action enter = all {
    phase == "Waiting", keepChecks, revoked' = revoked, phase' = "Inside",
  }
  action step = any { enroll, revoke, enter }
}
