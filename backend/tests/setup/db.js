import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replSet = null;

/**
 * Start an isolated single-node in-memory MongoDB replica set for tests.
 * Never connects to MongoDB Atlas or any external database.
 */
export async function startInMemoryReplSet() {
  if (!replSet) {
    replSet = await MongoMemoryReplSet.create({
      replSet: {
        count: 1,
        storageEngine: 'wiredTiger',
      },
    });
  }

  const uri = replSet.getUri();
  await mongoose.connect(uri);
  return { uri, replSet };
}

/**
 * Disconnect Mongoose and stop the in-memory replica set cleanly.
 */
export async function stopInMemoryReplSet() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}
