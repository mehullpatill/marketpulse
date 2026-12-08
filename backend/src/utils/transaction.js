import mongoose from 'mongoose';

/**
 * Execute `work(session)` inside a MongoDB multi-document replica-set transaction.
 * Keep work short and avoid external network/Socket.IO calls inside the callback;
 * emit notifications only after this helper resolves (post-commit).
 */
export async function withTransaction(work, options = {}) {
  if (typeof work !== 'function') {
    throw new TypeError('withTransaction requires a callback function');
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    }, options.transactionOptions);
    return result;
  } finally {
    await session.endSession();
  }
}
