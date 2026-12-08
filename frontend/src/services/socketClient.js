import { io } from 'socket.io-client';

let activeSocket = null;
const notificationSubscribers = new Set();

function notifySubscribers(handlerKey, payload) {
  for (const subscriber of notificationSubscribers) {
    const fn = subscriber?.[handlerKey];
    if (typeof fn === 'function') {
      fn(payload);
    }
  }
}

export function subscribeSocketNotifications(handlers = {}) {
  notificationSubscribers.add(handlers);
  return () => {
    notificationSubscribers.delete(handlers);
  };
}

/**
 * Connect to the same-origin Socket.IO server using the browser's httpOnly JWT cookie.
 * Never reads or passes a JWT manually from JavaScript.
 */
export function connectAuthenticatedSocket({
  onConnect,
  onDisconnect,
  onConnectError,
} = {}) {
  disconnectAuthenticatedSocket();

  const socket = io('/', {
    withCredentials: true,
    transports: ['websocket', 'polling'],
  });

  if (typeof onConnect === 'function') {
    socket.on('connect', () => onConnect(socket));
  }
  if (typeof onDisconnect === 'function') {
    socket.on('disconnect', (reason) => onDisconnect(reason));
  }
  if (typeof onConnectError === 'function') {
    socket.on('connect_error', (err) => onConnectError(err));
  }

  socket.on('notification:new', (payload) => {
    notifySubscribers('onNotificationNew', payload);
  });
  socket.on('notification:read', (payload) => {
    notifySubscribers('onNotificationRead', payload);
  });
  socket.on('notifications:read-all', (payload) => {
    notifySubscribers('onNotificationsReadAll', payload);
  });

  activeSocket = socket;
  return socket;
}

export function disconnectAuthenticatedSocket() {
  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
  }
}
