import mongoose from 'mongoose';

/**
 * Connect Mongoose to MongoDB without logging credentials or raw connection URIs.
 */
export async function connectDatabase(mongoUri, options = {}) {
  if (typeof mongoUri !== 'string' || mongoUri.trim().length === 0) {
    throw new Error('MongoDB connection URI must be a non-empty string');
  }

  if (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://')) {
    throw new Error('MongoDB connection URI must start with mongodb:// or mongodb+srv://');
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 10000,
    ...(options.dbName ? { dbName: options.dbName } : {}),
  });

  return mongoose.connection;
}

/**
 * Cleanly disconnect Mongoose when a connection is open or connecting.
 */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

/**
 * Return safe connection readiness metadata without exposing URI or hostnames.
 */
export function getDatabaseStatus() {
  return {
    readyState: mongoose.connection.readyState,
    isConnected: mongoose.connection.readyState === 1,
  };
}
