import { Task } from '../models/Task.js';
import {
  DEFAULT_TIMEZONE,
  endOfCalendarDay,
  getCalendarDateKey,
  getCalendarDateParts,
  startOfCalendarDay,
} from '../utils/timezone.js';
import { createIdempotentNotification } from '../services/notificationService.js';

function addCalendarDaysToKey(dateInput, days, timeZone) {
  const { year, month, day } = getCalendarDateParts(dateInput, timeZone);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const yyyy = String(shifted.getUTCFullYear()).padStart(4, '0');
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Send daily due-date reminders for Pending / In Progress tasks on active companies
 * whose due calendar date in `timeZone` is within [today, today + 3 days] inclusive.
 * Deduplicated durably via `Notification.dedupeKey = "<taskId>:<YYYY-MM-DD>"`.
 */
export async function runTaskReminderJob({
  now = new Date(),
  timeZone = DEFAULT_TIMEZONE,
  socketService = null,
} = {}) {
  const localDateKey = getCalendarDateKey(now, timeZone);
  const windowStart = startOfCalendarDay(localDateKey, timeZone);
  const endDateKey = addCalendarDaysToKey(now, 3, timeZone);
  const windowEnd = endOfCalendarDay(endDateKey, timeZone);

  const eligibleTasks = await Task.aggregate([
    {
      $match: {
        status: { $in: ['Pending', 'In Progress'] },
        dueAt: { $gte: windowStart, $lte: windowEnd },
      },
    },
    {
      $lookup: {
        from: 'companies',
        localField: 'companyId',
        foreignField: '_id',
        as: 'company',
      },
    },
    { $unwind: '$company' },
    { $match: { 'company.archivedAt': null } },
    { $project: { _id: 1, title: 1, assignedTo: 1, dueAt: 1 } },
  ]);

  let sentCount = 0;
  let skippedDuplicateCount = 0;

  for (const task of eligibleTasks) {
    const dueDateKey = getCalendarDateKey(task.dueAt, timeZone);
    const dedupeKey = `${task._id.toString()}:${localDateKey}`;

    const result = await createIdempotentNotification(
      {
        recipientId: task.assignedTo,
        type: 'task_reminder',
        title: 'Task due reminder',
        message: `Task "${task.title}" is due on ${dueDateKey}.`,
        entityType: 'Task',
        entityId: task._id,
        dedupeKey,
      },
      { socketService }
    );

    if (result.created) {
      sentCount += 1;
    } else {
      skippedDuplicateCount += 1;
    }
  }

  return {
    localDateKey,
    evaluatedCount: eligibleTasks.length,
    sentCount,
    skippedDuplicateCount,
  };
}
