import {
  blockPersonAction,
  personInfoAction,
  reportPersonAction,
  unblockPersonAction,
} from '../safety-actions'
import type { SafetyActions } from './PersonSheets'

/** Las actions que las páginas (server) le pasan a las vistas. */
export const safetyActions: SafetyActions = {
  info: personInfoAction,
  block: blockPersonAction,
  unblock: unblockPersonAction,
  report: reportPersonAction,
}
