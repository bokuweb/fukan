module Reserve {
  var balance: int
  var phase: str

  val covered = phase == "Draft" or balance <= 2 or balance >= 8
  action init = all { balance' = 0, phase' = "Draft" }
  action quote(n: int): bool = all {
    phase == "Draft", balance == 0, balance' = n, phase' = phase,
  }
  action standard = quote(5)
  action basic = quote(1)
  action premium = quote(8)
  action starter = quote(2)
  action plus = quote(9)
  action confirm = all {
    phase == "Draft", balance > 0, balance' = balance, phase' = "Open",
  }
  action renew = all {
    phase == "Open", phase' = "Renewing", balance' = balance,
  }
  action addFee = all {
    phase == "Renewing", phase' = "Closed", balance' = balance + 2,
  }
  action step = any { standard, basic, premium, starter, plus, confirm, renew, addFee }
}
