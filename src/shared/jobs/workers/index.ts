import type { PgBoss } from 'pg-boss'
import { registerMpWebhookWorker } from './process-mp-webhook.worker'
import { registerGenerateAbonadoSlotsWorker } from './generate-abonado-slots.worker'
import { registerSendEmailWorker } from './send-email.worker'
import { registerExpireTrialsWorker } from './expire-trials.worker'
import { registerAutoCompleteBookingsWorker } from './auto-complete-bookings.worker'
import { registerAutoCreditUnpaidWorker } from './auto-credit-unpaid.worker'
import { registerDunningRetryWorker } from './dunning-retry.worker'
import { registerDataRetentionCleanupWorker } from './data-retention-cleanup.worker'
import { registerExpirePendingBookingWorker } from './expire-pending-booking.worker'
import { registerRefreshMpTokensWorker } from './refresh-mp-tokens.worker'
import { registerReconcilePendingPaymentsWorker } from './reconcile-pending-payments.worker'
import { registerReconcileAccountingDriftWorker } from './reconcile-accounting-drift.worker'
import { registerReconcileSubscriptionsWorker } from './reconcile-subscriptions.worker'
import { registerRetryRefundsWorker } from './retry-refunds.worker'
import { registerHealthPingWorker } from './health-ping.worker'
import { registerDailySummaryWorker } from './daily-summary.worker'
import { registerOnboardingAbandonmentWorker } from './onboarding-abandonment.worker'
import { registerLifecycleEmailsWorker } from './lifecycle-emails.worker'
import { registerWhatsappTurnWorker } from './whatsapp-turn.worker'
import { registerRivalMailWorker } from './rival-mail.worker'
import { attachFailureHandlers } from '../dlq'
import { RETIRED_QUEUES } from '../definitions'
import { logger } from '@/shared/lib/logger'

/** Borra las colas dadas de baja (ver `RETIRED_QUEUES`). Idempotente. */
async function dropRetiredQueues(boss: PgBoss): Promise<void> {
  for (const name of RETIRED_QUEUES) {
    // Limpieza pura: si falla, se loguea y el worker arranca igual (se reintenta
    // en el próximo arranque). Nunca tirar registerAllWorkers por esto. En serie
    // a propósito: son dos colas y borrar toma lock sobre el schema de pg-boss.
    try {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      if (!(await boss.getQueue(name))) continue
      await boss.deleteQueue(name)
      logger.info('retired queue deleted', { module: 'workers', queue: name })
    } catch (err) {
      logger.error('retired queue delete failed', {
        module: 'workers',
        queue: name,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
}

export async function registerAllWorkers(boss: PgBoss): Promise<void> {
  await dropRetiredQueues(boss)
  await registerMpWebhookWorker(boss)
  await registerGenerateAbonadoSlotsWorker(boss)
  await registerSendEmailWorker(boss)
  await registerExpireTrialsWorker(boss)
  await registerAutoCompleteBookingsWorker(boss)
  await registerAutoCreditUnpaidWorker(boss)
  await registerDunningRetryWorker(boss)
  await registerDataRetentionCleanupWorker(boss)
  await registerExpirePendingBookingWorker(boss)
  await registerRefreshMpTokensWorker(boss)
  await registerReconcilePendingPaymentsWorker(boss)
  await registerReconcileAccountingDriftWorker(boss)
  await registerReconcileSubscriptionsWorker(boss)
  await registerRetryRefundsWorker(boss)
  await registerHealthPingWorker(boss)
  await registerDailySummaryWorker(boss)
  await registerOnboardingAbandonmentWorker(boss)
  await registerLifecycleEmailsWorker(boss)
  await registerWhatsappTurnWorker(boss)
  await registerRivalMailWorker(boss)
  // DLQ visibility (B10 T7): emit Sentry + structured log when a job exhausts
  // retries and fails. Must be last so every worker's queue exists first.
  await attachFailureHandlers(boss)
}
