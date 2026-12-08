import {
  listOwnNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '../services/notificationService.js';
import { sendSuccess } from '../utils/response.js';

export function createNotificationController() {
  return {
    async list(req, res, next) {
      try {
        const result = await listOwnNotifications(req.user._id, req.validated.query);
        return sendSuccess(res, {
          statusCode: 200,
          data: { items: result.items },
          meta: {
            pagination: result.pagination,
            unreadCount: result.unreadCount,
          },
        });
      } catch (err) {
        return next(err);
      }
    },

    async markRead(req, res, next) {
      try {
        const notification = await markNotificationAsRead(
          req.user._id,
          req.validated.params.id,
          { socketService: req.app.locals.socketService }
        );
        return sendSuccess(res, {
          statusCode: 200,
          data: { notification },
        });
      } catch (err) {
        return next(err);
      }
    },

    async markAllRead(req, res, next) {
      try {
        const result = await markAllNotificationsAsRead(req.user._id, {
          socketService: req.app.locals.socketService,
        });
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
