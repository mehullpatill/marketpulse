import {
  createCampaign,
  deleteCampaign,
  getCampaignById,
  getCampaignReport,
  listCampaignMembers,
  listCampaigns,
  updateCampaign,
} from '../services/campaignService.js';
import { sendSuccess } from '../utils/response.js';

export function createCampaignController({ timeZone = undefined } = {}) {
  return {
    async list(req, res, next) {
      try {
        const result = await listCampaigns(req.validated.query, req.user);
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
        const campaign = await createCampaign(req.validated.body, req.user, {
          timeZone: req.app?.locals?.appTimeZone ?? timeZone,
        });
        return sendSuccess(res, {
          statusCode: 201,
          data: { campaign },
        });
      } catch (err) {
        return next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const campaign = await getCampaignById(req.validated.params.id, req.user);
        return sendSuccess(res, {
          statusCode: 200,
          data: { campaign },
        });
      } catch (err) {
        return next(err);
      }
    },

    async update(req, res, next) {
      try {
        const campaign = await updateCampaign(
          req.validated.params.id,
          req.validated.body,
          req.user,
          {
            socketService: req.app?.locals?.socketService,
            timeZone: req.app?.locals?.appTimeZone ?? timeZone,
          }
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { campaign },
        });
      } catch (err) {
        return next(err);
      }
    },

    async remove(req, res, next) {
      try {
        const result = await deleteCampaign(req.validated.params.id, req.user);
        return sendSuccess(res, {
          statusCode: 200,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },

    async members(req, res, next) {
      try {
        const result = await listCampaignMembers(
          req.validated.params.id,
          req.validated.query,
          req.user
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { items: result.items },
          meta: { pagination: result.pagination },
        });
      } catch (err) {
        return next(err);
      }
    },

    async report(req, res, next) {
      try {
        const report = await getCampaignReport(req.validated.params.id, req.user, {
          timeZone: req.app?.locals?.appTimeZone ?? timeZone,
        });
        return sendSuccess(res, {
          statusCode: 200,
          data: report,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
