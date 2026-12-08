import { identifyVisitor, trackPublicEvent } from '../services/trackingService.js';
import { sendSuccess } from '../utils/response.js';

export function createTrackingController() {
  return {
    async recordEvent(req, res, next) {
      try {
        const result = await trackPublicEvent({
          idempotencyKey: req.idempotencyKey,
          body: req.validated.body,
          socketService: req.app?.locals?.socketService,
        });
        return sendSuccess(res, {
          statusCode: result.statusCode,
          data: result.data,
        });
      } catch (err) {
        return next(err);
      }
    },

    async identify(req, res, next) {
      try {
        const result = await identifyVisitor({
          idempotencyKey: req.idempotencyKey,
          body: req.validated.body,
          socketService: req.app?.locals?.socketService,
          timeZone: req.app?.locals?.appTimeZone,
        });
        return sendSuccess(res, {
          statusCode: result.statusCode,
          data: result.data,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
