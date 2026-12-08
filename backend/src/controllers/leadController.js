import {
  addLeadNote,
  assignLead,
  createLead,
  getLeadById,
  listLeads,
  updateLead,
} from '../services/leadService.js';
import { sendSuccess } from '../utils/response.js';

export function createLeadController() {
  return {
    async list(req, res, next) {
      try {
        const result = await listLeads(req.validated.query, req.user);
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
        const lead = await createLead(req.validated.body, req.user, {
          socketService: req.app?.locals?.socketService,
        });
        return sendSuccess(res, {
          statusCode: 201,
          data: { lead },
        });
      } catch (err) {
        return next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const lead = await getLeadById(req.validated.params.id, req.user);
        return sendSuccess(res, {
          statusCode: 200,
          data: { lead },
        });
      } catch (err) {
        return next(err);
      }
    },

    async update(req, res, next) {
      try {
        const lead = await updateLead(
          req.validated.params.id,
          req.validated.body,
          req.user,
          {
            socketService: req.app?.locals?.socketService,
            timeZone: req.app?.locals?.appTimeZone,
          }
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { lead },
        });
      } catch (err) {
        return next(err);
      }
    },

    async assign(req, res, next) {
      try {
        const lead = await assignLead(
          req.validated.params.id,
          req.validated.body,
          req.user,
          { socketService: req.app?.locals?.socketService }
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { lead },
        });
      } catch (err) {
        return next(err);
      }
    },

    async addNote(req, res, next) {
      try {
        const note = await addLeadNote(
          req.validated.params.id,
          req.validated.body,
          req.user
        );
        return sendSuccess(res, {
          statusCode: 201,
          data: { note },
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
