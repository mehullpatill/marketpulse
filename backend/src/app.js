import express from 'express';
import { createTrackingCorsMiddleware } from './middleware/cors.js';
import { createCsrfMiddleware } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { applySecurityMiddleware } from './middleware/security.js';
import { createAnalyticsRouter } from './routes/analyticsRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createCampaignRouter } from './routes/campaignRoutes.js';
import { createCompanyRouter } from './routes/companyRoutes.js';
import { createContactRouter } from './routes/contactRoutes.js';
import { createLeadRouter } from './routes/leadRoutes.js';
import { createNotificationRouter } from './routes/notificationRoutes.js';
import { createTaskRouter } from './routes/taskRoutes.js';
import { createTrackingRouter } from './routes/trackingRoutes.js';
import { createUserRouter } from './routes/userRoutes.js';

/**
 * Construct the configured Express application without side-effect DB/listen startup.
 */
export function createApp(config, options = {}) {
  const app = express();
  const { jsonParser } = applySecurityMiddleware(app, config, {
    jsonLimit: options.jsonLimit,
  });

  app.use('/api/public/tracking', createTrackingCorsMiddleware(config.DEMO_ORIGIN));
  app.use('/api', createCsrfMiddleware({ crmOrigin: config.CRM_ORIGIN }));
  app.use('/api', jsonParser);

  const rateLimiters = options.rateLimiters || createRateLimiters(options.rateLimitOverrides);
  app.locals.rateLimiters = rateLimiters;
  app.locals.appTimeZone = config.APP_TIMEZONE;
  if (options.socketService) {
    app.locals.socketService = options.socketService;
  }
  if (options.campaignAudienceService) {
    app.locals.campaignAudienceService = options.campaignAudienceService;
  }
  if (options.companyNowProvider) {
    app.locals.companyNowProvider = options.companyNowProvider;
  }
  if (options.taskNowProvider) {
    app.locals.taskNowProvider = options.taskNowProvider;
  }
  if (options.analyticsNowProvider) {
    app.locals.analyticsNowProvider = options.analyticsNowProvider;
  }

  if (typeof options.registerRoutes === 'function') {
    options.registerRoutes(app, { config, rateLimiters });
  }

  app.use('/api/public/tracking', createTrackingRouter({ rateLimiters }));
  app.use('/api/auth', createAuthRouter({ config, rateLimiters }));
  app.use('/api/users', createUserRouter({ config, rateLimiters }));
  app.use(
    '/api/companies',
    createCompanyRouter({
      config,
      campaignAudienceService: options.campaignAudienceService,
      nowProvider: options.companyNowProvider,
    })
  );
  app.use('/api/contacts', createContactRouter({ config }));
  app.use('/api/leads', createLeadRouter({ config }));
  app.use('/api/campaigns', createCampaignRouter({ config }));
  app.use('/api/tasks', createTaskRouter({ config }));
  app.use('/api/analytics', createAnalyticsRouter({ config }));
  app.use('/api/notifications', createNotificationRouter({ config }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
