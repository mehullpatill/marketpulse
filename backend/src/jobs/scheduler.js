import cron from 'node-cron';
import { DEFAULT_TIMEZONE } from '../utils/timezone.js';
import { runAudienceReconcileJob } from './audienceReconcileJob.js';
import { runTaskReminderJob } from './reminderJob.js';

export const TASK_REMINDER_CRON = '0 9 * * *';
export const AUDIENCE_RECONCILE_CRON = '15 9 * * *';

/**
 * Register the single-instance node-cron jobs in `config.APP_TIMEZONE`
 * and run the current-date reminder startup catch-up scan once.
 */
export function startScheduler({
  config,
  socketService = null,
  runCatchUp = true,
} = {}) {
  const timeZone = config?.APP_TIMEZONE || DEFAULT_TIMEZONE;

  const reminderTask = cron.schedule(
    TASK_REMINDER_CRON,
    () => {
      runTaskReminderJob({ timeZone, socketService }).catch((err) => {
        console.error('Task reminder job failed:', err?.message || 'Unknown error');
      });
    },
    { timezone: timeZone }
  );

  const reconcileTask = cron.schedule(
    AUDIENCE_RECONCILE_CRON,
    () => {
      runAudienceReconcileJob().catch((err) => {
        console.error('Audience reconciliation job failed:', err?.message || 'Unknown error');
      });
    },
    { timezone: timeZone }
  );

  if (typeof reminderTask.unref === 'function') reminderTask.unref();
  if (typeof reconcileTask.unref === 'function') reconcileTask.unref();

  let catchUpPromise = Promise.resolve(null);
  if (runCatchUp) {
    catchUpPromise = runTaskReminderJob({ timeZone, socketService }).catch((err) => {
      console.error('Startup reminder catch-up failed:', err?.message || 'Unknown error');
      return null;
    });
  }

  return {
    timeZone,
    reminderCron: TASK_REMINDER_CRON,
    reconcileCron: AUDIENCE_RECONCILE_CRON,
    reminderTask,
    reconcileTask,
    catchUpPromise,
    async stop() {
      reminderTask.stop();
      reconcileTask.stop();
      if (typeof reminderTask.destroy === 'function') reminderTask.destroy();
      if (typeof reconcileTask.destroy === 'function') reconcileTask.destroy();
      await catchUpPromise;
    },
  };
}
