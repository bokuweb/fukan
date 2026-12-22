module Deploy {
  var signed: bool
  var reviewed: bool
  var emergency: bool
  var tested: bool
  var waived: bool
  var phase: str

  val allowed = phase != "Live" or
    (signed and (reviewed or emergency) and (tested or waived))

  action init = all {
    signed' = false, reviewed' = false, emergency' = false,
    tested' = false, waived' = false, phase' = "Draft",
  }
  action prepare = all {
    phase == "Draft",
    {
      nondet s = Set(false, true).oneOf()
      nondet r = Set(false, true).oneOf()
      nondet e = Set(false, true).oneOf()
      nondet t = Set(false, true).oneOf()
      nondet w = Set(false, true).oneOf()
      all {
        signed' = s, reviewed' = r, emergency' = e,
        tested' = t, waived' = w, phase' = "Ready",
      }
    },
  }
  action deploy = all {
    phase == "Ready", phase' = "Live",
    signed' = signed, reviewed' = reviewed, emergency' = emergency,
    tested' = tested, waived' = waived,
  }
  action step = any { prepare, deploy }
}
