import { createCompanyService } from '../services/companyService.js';
import { sendSuccess } from '../utils/response.js';

export function createCompanyController(defaultOptions = {}) {
  function resolveService(req) {
    return createCompanyService({
      campaignAudienceService:
        req.app?.locals?.campaignAudienceService ?? defaultOptions.campaignAudienceService ?? undefined,
      nowProvider:
        req.app?.locals?.companyNowProvider ?? defaultOptions.nowProvider ?? null,
    });
  }

  return {
    async list(req, res, next) {
      try {
        const result = await resolveService(req).listCompanies(req.validated.query, req.user);
        return sendSuccess(res, {
          statusCode: 200,
          data: { items: result.items },
          meta: { pagination: result.pagination },
        });
      } catch (err) {
        return next(err);
      }
    },

    async create(req, res, next) {
      try {
        const company = await resolveService(req).createCompany(req.validated.body, req.user);
        return sendSuccess(res, {
          statusCode: 201,
          data: { company },
        });
      } catch (err) {
        return next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const company = await resolveService(req).getCompanyById(
          req.validated.params.id,
          req.validated.query,
          req.user
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { company },
        });
      } catch (err) {
        return next(err);
      }
    },

    async update(req, res, next) {
      try {
        const company = await resolveService(req).updateCompany(
          req.validated.params.id,
          req.validated.body,
          req.user
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { company },
        });
      } catch (err) {
        return next(err);
      }
    },

    async assignOwner(req, res, next) {
      try {
        const company = await resolveService(req).assignCompanyOwner(
          req.validated.params.id,
          req.validated.body,
          req.user
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { company },
        });
      } catch (err) {
        return next(err);
      }
    },

    async archive(req, res, next) {
      try {
        const result = await resolveService(req).archiveCompany(
          req.validated.params.id,
          req.user
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },

    async restore(req, res, next) {
      try {
        const company = await resolveService(req).restoreCompany(
          req.validated.params.id,
          req.user
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { company },
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
