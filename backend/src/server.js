import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { loadEnv } from './config/env.js';
import { startScheduler } from './jobs/scheduler.js';
import { createSocketServer } from './sockets/index.js';

let activeHttpServer = null;
let activeSocketService = null;
let activeScheduler = null;
let shuttingDown = false;

/**
 * Initialize validated configuration, MongoDB connection, Express app, Socket.IO server,
 * and optional HTTP listener.
 */
export async function startServer(options = {}) {
  const config = loadEnv(options);
  await connectDatabase(config.MONGODB_URI, options.dbOptions);

  const app = createApp(config, options.appOptions);
  const httpServer = http.createServer(app);
  const socketService = createSocketServer(httpServer, config);
  app.locals.socketService = socketService;

  const shouldListen = options.listen ?? config.NODE_ENV !== 'test';

  if (shouldListen) {
    const listenPort = options.port ?? config.PORT;
    await new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(listenPort, () => {
        httpServer.removeListener('error', reject);
        resolve();
      });
    });
    activeHttpServer = httpServer;
  }

  activeSocketService = socketService;

  const shouldStartScheduler = options.startScheduler ?? config.NODE_ENV !== 'test';
  if (shouldStartScheduler) {
    activeScheduler = startScheduler({
      config,
      socketService,
      runCatchUp: options.runCatchUp ?? true,
    });
  }

  return { config, app, httpServer, socketService, scheduler: activeScheduler };
}

/**
 * Gracefully close Socket.IO, HTTP listener, and MongoDB connection.
 */
export async function stopServer() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  try {
    if (activeScheduler) {
      await activeScheduler.stop();
      activeScheduler = null;
    }
    if (activeSocketService) {
      await activeSocketService.close();
      activeSocketService = null;
      activeHttpServer = null;
    } else if (activeHttpServer && activeHttpServer.listening) {
      await new Promise((resolve, reject) => {
        activeHttpServer.close((err) => (err ? reject(err) : resolve()));
      });
      activeHttpServer = null;
    }
    await disconnectDatabase();
  } finally {
    shuttingDown = false;
  }
}

export function registerShutdownHandlers(processRef = process) {
  const handleSignal = async () => {
    try {
      await stopServer();
      processRef.exit(0);
    } catch (err) {
      console.error('Shutdown error:', err?.name || 'Error');
      processRef.exit(1);
    }
  };

  processRef.once('SIGINT', handleSignal);
  processRef.once('SIGTERM', handleSignal);
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  registerShutdownHandlers();
  startServer({ listen: true })
    .then(({ config }) => {
      console.log(
        `MarketPulse backend listening on port ${config.PORT} (${config.NODE_ENV}, timezone: ${config.APP_TIMEZONE})`
      );
    })
    .catch((err) => {
      console.error('Startup failed:', err?.message || 'Configuration or database error');
      process.exit(1);
    });
}
