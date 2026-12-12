/* Priority Scoring module (FR-05, SDD 5.5) — the rule is data (system_config), not code. */
"use strict";
const { SYS } = require("../config");
function calculate(urgency, safetyRisk) {
  if (safetyRisk === true) return SYS.priorityRule.safetyRiskPriority;
  return SYS.priorityRule.urgencyToPriority[urgency];
}
module.exports = { calculate };
