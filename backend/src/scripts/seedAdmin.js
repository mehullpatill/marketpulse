import { pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { loadEnv } from '../config/env.js';
import { User } from '../models/User.js';
import { BCRYPT_SALT_ROUNDS } from '../services/authService.js';
import { emailSchema, passwordPolicySchema } from '../validators/authValidators.js';

const seedConfigSchema = z.object({
  SEED_ADMIN_NAME: z
    .string({ error: 'SEED_ADMIN_NAME is required.' })
    .trim()
    .min(1, 'SEED_ADMIN_NAME is required.')
    .max(120, 'SEED_ADMIN_NAME must not exceed 120 characters.'),
  SEED_ADMIN_EMAIL: emailSchema.refine(
    (val) => val !== '<admin-email-placeholder>',
    'SEED_ADMIN_EMAIL must not use the example placeholder.'
  ),
  SEED_ADMIN_PASSWORD: passwordPolicySchema.refine(
    (val) => val !== '<admin-password-placeholder>',
    'SEED_ADMIN_PASSWORD must not use the example placeholder.'
  ),
});

/**
 * Idempotently seed the initial Active Admin from environment variables.
 * Never hardcodes credentials and never logs password or MongoDB URI.
 */
export async function seedAdmin(options = {}) {
  const env = loadEnv(options);
  const parsed = seedConfigSchema.safeParse(env);
  if (!parsed.success) {
    const summary = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'seed'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid seed Admin configuration: ${summary}`);
  }

  const {
    SEED_ADMIN_NAME: name,
    SEED_ADMIN_EMAIL: email,
    SEED_ADMIN_PASSWORD: password,
  } = parsed.data;

  const shouldConnect = options.connect ?? false;
  if (shouldConnect) {
    await connectDatabase(env.MONGODB_URI, options.dbOptions);
  }

  try {
    const existing = await User.findOne({ email });
    if (existing) {
      if (existing.role === 'Admin' && existing.status === 'Active') {
        return {
          action: 'unchanged',
          userId: existing._id.toString(),
          email: existing.email,
        };
      }
      throw new Error(
        'Cannot seed Admin: an existing non-Admin or non-Active user already owns the configured seed email.'
      );
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
    const created = await User.create({
      name,
      email,
      passwordHash,
      role: 'Admin',
      status: 'Active',
      managerId: null,
      approvedAt: new Date(),
    });

    return {
      action: 'created',
      userId: created._id.toString(),
      email: created.email,
    };
  } finally {
    if (shouldConnect) {
      await disconnectDatabase();
    }
  }
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  seedAdmin({ connect: true })
    .then((result) => {
      console.log(`Seed Admin completed (${result.action}, userId: ${result.userId})`);
    })
    .catch((err) => {
      console.error('Seed Admin failed:', err?.message || 'Unexpected error');
      process.exit(1);
    });
}
