import express from 'express';
import { createTrackingController } from '../controllers/trackingController.js';
import { validateRequest } from '../middleware/validate.js';
import { emptyObjectSchema } from '../validators/authValidators.js';
import {
  requireIdempotencyKeyHeader,
  trackingEventsBodySchema,
  trackingIdentifyBodySchema,
} from '../validators/trackingValidators.js';

export function createTrackingRouter({ rateLimiters }) {
  const router = express.Router();
  const controller = createTrackingController();

  router.post(
    '/events',
    rateLimiters.trackingIp,
    rateLimiters.trackingVisitor,
    requireIdempotencyKeyHeader,
    validateRequest({ query: emptyObjectSchema, body: trackingEventsBodySchema }),
    controller.recordEvent
  );

  router.post(
    '/identify',
    rateLimiters.trackingIp,
    rateLimiters.trackingVisitor,
    requireIdempotencyKeyHeader,
    validateRequest({ query: emptyObjectSchema, body: trackingIdentifyBodySchema }),
    controller.identify
  );

  return router;
}
