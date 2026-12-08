import { io } from 'socket.io-client';

let activeSocket = null;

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
