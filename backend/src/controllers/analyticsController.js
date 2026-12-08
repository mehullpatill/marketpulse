import {
  getMarketingAnalytics,
  getSalesAnalytics,
} from '../services/analyticsService.js';
import { sendSuccess } from '../utils/response.js';

function serviceOptions(req) {
  return {
    timeZone: req.app?.locals?.appTimeZone,
    nowProvider: req.app?.locals?.analyticsNowProvider,
  };
}

export function createAnalyticsController() {
  return {
    async sales(req, res, next) {
      try {
        const data = await getSalesAnalytics(
          req.validated.query,
          req.user,
          serviceOptions(req)
        );
        return sendSuccess(res, { statusCode: 200, data });
      } catch (err) {
        return next(err);
      }
    },

    async marketing(req, res, next) {
      try {
        const data = await getMarketingAnalytics(
          req.validated.query,
          req.user,
          serviceOptions(req)
        );
        return sendSuccess(res, { statusCode: 200, data });
      } catch (err) {
        return next(err);
      }
    },
  };
}
