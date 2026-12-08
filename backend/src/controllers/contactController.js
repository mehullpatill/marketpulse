import {
  createContact,
  deleteContact,
  getContactById,
  listContacts,
  updateContact,
} from '../services/contactService.js';
import { sendSuccess } from '../utils/response.js';

export function createContactController() {
  return {
    async list(req, res, next) {
      try {
        const result = await listContacts(req.validated.query, req.user);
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
        const contact = await createContact(req.validated.body, req.user);
        return sendSuccess(res, {
          statusCode: 201,
          data: { contact },
        });
      } catch (err) {
        return next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const contact = await getContactById(req.validated.params.id, req.user);
        return sendSuccess(res, {
          statusCode: 200,
          data: { contact },
        });
      } catch (err) {
        return next(err);
      }
    },

    async update(req, res, next) {
      try {
        const contact = await updateContact(
          req.validated.params.id,
          req.validated.body,
          req.user
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { contact },
        });
      } catch (err) {
        return next(err);
      }
    },

    async remove(req, res, next) {
      try {
        const result = await deleteContact(
          req.validated.params.id,
          req.validated.body,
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
  };
}
