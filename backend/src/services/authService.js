import bcrypt from 'bcrypt';
import { User } from '../models/User.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';

export const BCRYPT_SALT_ROUNDS = 10;

// Precomputed dummy hash to equalize timing when login email does not exist.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('marketpulse-timing-dummy', BCRYPT_SALT_ROUNDS);

export function toRegisterUserDTO(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
  };
}

export function toLoginUserDTO(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
  };
}

export function toSelfUserDTO(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    managerId: user.managerId ? user.managerId.toString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

/**
 * Public self-registration: always creates a Pending Sales Representative.
 */
export async function registerUser({ name, email, password }) {
  const existing = await User.findOne({ email }).select('_id').lean();
  if (existing) {
    throw new AppError(409, ERROR_CODES.CONFLICT, 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  try {
    const created = await User.create({
      name,
      email,
      passwordHash,
      role: 'Sales Representative',
      status: 'Pending',
    });
    return toRegisterUserDTO(created);
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(409, ERROR_CODES.CONFLICT, 'An account with this email already exists.');
    }
    throw err;
  }
}

/**
 * Authenticate by email and password, verifying credentials before checking account status.
 */
export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');

  const hashToCheck = user?.passwordHash || DUMMY_PASSWORD_HASH;
  const passwordValid = await bcrypt.compare(password, hashToCheck);

  if (!user || !passwordValid) {
    throw new AppError(401, ERROR_CODES.AUTHENTICATION_REQUIRED, 'Invalid email or password.');
  }

  if (user.status !== 'Active') {
    throw new AppError(403, ERROR_CODES.ACCOUNT_NOT_ACTIVE, 'Account is not active.');
  }

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  return {
    user,
    userDto: toLoginUserDTO(user),
  };
}

/**
 * Update authenticated user's own name and/or email (requires currentPassword for email change).
 */
export async function updateOwnProfile(userId, { name, email, currentPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError(401, ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.');
  }
  if (user.status !== 'Active') {
    throw new AppError(403, ERROR_CODES.ACCOUNT_NOT_ACTIVE, 'Account is not active.');
  }

  if (email !== undefined) {
    const validPassword = await bcrypt.compare(currentPassword || '', user.passwordHash);
    if (!validPassword) {
      throw new AppError(
        401,
        ERROR_CODES.AUTHENTICATION_REQUIRED,
        'Current password is incorrect.'
      );
    }

    if (email !== user.email) {
      const duplicate = await User.findOne({ email, _id: { $ne: user._id } })
        .select('_id')
        .lean();
      if (duplicate) {
        throw new AppError(409, ERROR_CODES.CONFLICT, 'An account with this email already exists.');
      }
      user.email = email;
    }
  }

  if (name !== undefined) {
    user.name = name;
  }

  try {
    await user.save();
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(409, ERROR_CODES.CONFLICT, 'An account with this email already exists.');
    }
    throw err;
  }

  return toSelfUserDTO(user);
}

/**
 * Change authenticated user's password after verifying currentPassword.
 * Other issued JWT sessions remain valid until expiry (accepted v1 limitation, api-contract.md §A4).
 */
export async function changeOwnPassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError(401, ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.');
  }
  if (user.status !== 'Active') {
    throw new AppError(403, ERROR_CODES.ACCOUNT_NOT_ACTIVE, 'Account is not active.');
  }

  const validPassword = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!validPassword) {
    throw new AppError(
      401,
      ERROR_CODES.AUTHENTICATION_REQUIRED,
      'Current password is incorrect.'
    );
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
  await user.save();
}
