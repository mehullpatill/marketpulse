import { listActivities } from '../services/activityService.js';
import { sendSuccess } from '../utils/response.js';

export function createActivityController() {
  return {
    async list(req, res, next) {
      try {
        const result = await listActivities(req.validated.query, req.user, {
          timeZone: req.app?.locals?.appTimeZone,
        });
        return sendSuccess(res, {
          statusCode: 200,
          data: { items: result.items },
          meta: { pagination: result.pagination },
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
