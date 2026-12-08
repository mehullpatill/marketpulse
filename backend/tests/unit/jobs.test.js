import cron from 'node-cron';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIENCE_RECONCILE_CRON,
  startScheduler,
  TASK_REMINDER_CRON,
} from '../../src/jobs/scheduler.js';

describe('TASK-016 scheduler registration and shutdown', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers daily 09:00 reminder and 09:15 audience reconciliation in APP_TIMEZONE and stops cleanly', async () => {
    const mockStop1 = vi.fn();
    const mockDestroy1 = vi.fn();
    const mockStop2 = vi.fn();
    const mockDestroy2 = vi.fn();

    const scheduleSpy = vi
      .spyOn(cron, 'schedule')
      .mockReturnValueOnce({
        stop: mockStop1,
        destroy: mockDestroy1,
        unref: vi.fn(),
      })
      .mockReturnValueOnce({
        stop: mockStop2,
        destroy: mockDestroy2,
        unref: vi.fn(),
      });

    const scheduler = startScheduler({
      config: { APP_TIMEZONE: 'Asia/Kolkata' },
      runCatchUp: false,
    });

    expect(scheduleSpy).toHaveBeenCalledTimes(2);
    expect(scheduleSpy).toHaveBeenNthCalledWith(
      1,
      TASK_REMINDER_CRON,
      expect.any(Function),
      { timezone: 'Asia/Kolkata' }
    );
    expect(scheduleSpy).toHaveBeenNthCalledWith(
      2,
      AUDIENCE_RECONCILE_CRON,
      expect.any(Function),
      { timezone: 'Asia/Kolkata' }
    );

    await scheduler.stop();
    expect(mockStop1).toHaveBeenCalledTimes(1);
    expect(mockDestroy1).toHaveBeenCalledTimes(1);
    expect(mockStop2).toHaveBeenCalledTimes(1);
    expect(mockDestroy2).toHaveBeenCalledTimes(1);
  });
});
