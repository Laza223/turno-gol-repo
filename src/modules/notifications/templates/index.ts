export type EmailContent = { subject: string; html: string; text?: string }

import { renderBookingConfirmed, type BookingConfirmedData } from './booking-confirmed'
import { renderBookingCanceled, type BookingCanceledData } from './booking-canceled'
import {
  renderBookingCanceledByComplex,
  type BookingCanceledByComplexData,
} from './booking-canceled-by-complex'
import { renderBookingRescheduled, type BookingRescheduledData } from './booking-rescheduled'
import { renderAdminNewBooking, type AdminNewBookingData } from './admin-new-booking'
import { renderStaffAlert, type StaffAlertData } from './staff-alert'
import { renderTrialWelcome, type TrialWelcomeData } from './trial-welcome'
import { renderTrialEnding, type TrialEndingData } from './trial-ending'
import { renderTrialExpired, type TrialExpiredData } from './trial-expired'
import { renderDunningPaymentFailed, type DunningPaymentFailedData } from './dunning-payment-failed'
import { renderDunningReminder, type DunningReminderData } from './dunning-reminder'
import { renderTrialFollowup, type TrialFollowupData } from './trial-followup'
import { renderTrialFirstCharge, type TrialFirstChargeData } from './trial-first-charge'
import { renderExpiredFollowup, type ExpiredFollowupData } from './expired-followup'
import { renderAnnualRenewal, type AnnualRenewalData } from './annual-renewal'
import { renderDepositExpired, type DepositExpiredData } from './deposit-expired'
import { renderAdminTransferExpired, type AdminTransferExpiredData } from './admin-transfer-expired'
import { renderAdminLatePayment, type AdminLatePaymentData } from './admin-late-payment'
import {
  renderPlayerLatePaymentRefunded,
  type PlayerLatePaymentRefundedData,
} from './player-late-payment-refunded'
import {
  renderAdminRefundPendingReminder,
  type AdminRefundPendingReminderData,
} from './admin-refund-pending-reminder'
import {
  renderAdminExternalRefundDetected,
  type AdminExternalRefundDetectedData,
} from './admin-external-refund-detected'
import {
  renderSubscriptionActivated,
  type SubscriptionActivatedData,
} from './subscription-activated'
import { renderSubscriptionRenewed, type SubscriptionRenewedData } from './subscription-renewed'
import { renderSubscriptionCanceled, type SubscriptionCanceledData } from './subscription-canceled'
import {
  renderSubscriptionSuspended,
  type SubscriptionSuspendedData,
} from './subscription-suspended'
import { renderPlanNotActive, type PlanNotActiveData } from './plan-not-active'
import {
  renderTenantDeletionWarning,
  type TenantDeletionWarningData,
} from './tenant-deletion-warning'
import { renderDailySummary, type DailySummaryData } from './daily-summary'
import { renderOnboardingAbandoned, type OnboardingAbandonedData } from './onboarding-abandoned'
import { renderRivalJoinRequest, type RivalJoinRequestData } from './rival-join-request'
import { renderRivalAccepted, type RivalAcceptedData } from './rival-accepted'
import { renderRivalCanceled, type RivalCanceledData } from './rival-canceled'
import { renderRivalAlert, type RivalAlertData } from './rival-alert'
import { renderRivalPromoted, type RivalPromotedData } from './rival-promoted'
import {
  renderRivalSearchAccepted,
  renderRivalSearchApplied,
  type RivalSearchMailData,
} from './rival-search'

export {
  renderBookingConfirmed,
  renderBookingCanceled,
  renderBookingCanceledByComplex,
  renderBookingRescheduled,
  renderAdminNewBooking,
  renderTrialWelcome,
  renderTrialEnding,
  renderTrialExpired,
  renderDunningPaymentFailed,
  renderDunningReminder,
  renderDepositExpired,
  renderAdminTransferExpired,
  renderAdminLatePayment,
  renderPlayerLatePaymentRefunded,
  renderAdminRefundPendingReminder,
  renderOnboardingAbandoned,
  // `renderAdminExternalRefundDetected` NO se re-exporta (B5): nadie lo
  // importaba por nombre. Sigue vivo vía el mapa RENDERERS de más abajo, que
  // es como lo despacha `renderTemplate`. Este bloque existe para que los
  // tests puedan probar cada plantilla suelta, así que su ausencia acá es la
  // marca de la única plantilla sin test — agregale el test y volvés a poner
  // el nombre.
}

type TemplateDataMap = {
  booking_confirmed: BookingConfirmedData
  booking_canceled: BookingCanceledData
  booking_canceled_by_complex: BookingCanceledByComplexData
  booking_rescheduled: BookingRescheduledData
  admin_new_booking: AdminNewBookingData
  staff_alert: StaffAlertData
  trial_welcome: TrialWelcomeData
  trial_ending: TrialEndingData
  trial_expired: TrialExpiredData
  dunning_payment_failed: DunningPaymentFailedData
  dunning_reminder: DunningReminderData
  trial_followup: TrialFollowupData
  trial_first_charge: TrialFirstChargeData
  expired_followup: ExpiredFollowupData
  annual_renewal: AnnualRenewalData
  deposit_expired: DepositExpiredData
  admin_transfer_expired: AdminTransferExpiredData
  admin_late_payment: AdminLatePaymentData
  player_late_payment_refunded: PlayerLatePaymentRefundedData
  admin_refund_pending_reminder: AdminRefundPendingReminderData
  admin_external_refund_detected: AdminExternalRefundDetectedData
  subscription_activated: SubscriptionActivatedData
  subscription_renewed: SubscriptionRenewedData
  subscription_canceled: SubscriptionCanceledData
  subscription_suspended: SubscriptionSuspendedData
  plan_not_active: PlanNotActiveData
  tenant_deletion_warning: TenantDeletionWarningData
  daily_summary: DailySummaryData
  onboarding_abandoned: OnboardingAbandonedData
  rival_join_request: RivalJoinRequestData
  rival_accepted: RivalAcceptedData
  rival_canceled: RivalCanceledData
  rival_alert: RivalAlertData
  rival_md_promoted: RivalPromotedData
  rival_search_applied: RivalSearchMailData
  rival_search_accepted: RivalSearchMailData
}

export type TemplateName = keyof TemplateDataMap

const RENDERERS: { [K in TemplateName]: (data: TemplateDataMap[K]) => EmailContent } = {
  booking_confirmed: renderBookingConfirmed,
  booking_canceled: renderBookingCanceled,
  booking_canceled_by_complex: renderBookingCanceledByComplex,
  booking_rescheduled: renderBookingRescheduled,
  admin_new_booking: renderAdminNewBooking,
  staff_alert: renderStaffAlert,
  trial_welcome: renderTrialWelcome,
  trial_ending: renderTrialEnding,
  trial_expired: renderTrialExpired,
  dunning_payment_failed: renderDunningPaymentFailed,
  dunning_reminder: renderDunningReminder,
  trial_followup: renderTrialFollowup,
  trial_first_charge: renderTrialFirstCharge,
  expired_followup: renderExpiredFollowup,
  annual_renewal: renderAnnualRenewal,
  deposit_expired: renderDepositExpired,
  admin_transfer_expired: renderAdminTransferExpired,
  admin_late_payment: renderAdminLatePayment,
  player_late_payment_refunded: renderPlayerLatePaymentRefunded,
  admin_refund_pending_reminder: renderAdminRefundPendingReminder,
  admin_external_refund_detected: renderAdminExternalRefundDetected,
  subscription_activated: renderSubscriptionActivated,
  subscription_renewed: renderSubscriptionRenewed,
  subscription_canceled: renderSubscriptionCanceled,
  subscription_suspended: renderSubscriptionSuspended,
  plan_not_active: renderPlanNotActive,
  tenant_deletion_warning: renderTenantDeletionWarning,
  daily_summary: renderDailySummary,
  onboarding_abandoned: renderOnboardingAbandoned,
  rival_join_request: renderRivalJoinRequest,
  rival_accepted: renderRivalAccepted,
  rival_canceled: renderRivalCanceled,
  rival_alert: renderRivalAlert,
  rival_md_promoted: renderRivalPromoted,
  rival_search_applied: renderRivalSearchApplied,
  rival_search_accepted: renderRivalSearchAccepted,
}

export function renderTemplate(name: TemplateName, data: unknown): EmailContent {
  const renderer = RENDERERS[name] as (d: unknown) => EmailContent
  return renderer(data)
}

export function isTemplateName(name: string): name is TemplateName {
  return name in RENDERERS
}
