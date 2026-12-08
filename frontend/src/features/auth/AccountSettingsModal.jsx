import { useState } from 'react';
import { FormField } from '../../components/FormField.jsx';
import { useAuth } from '../../hooks/useAuth.js';

const MIN_PASSWORD_CHARS = 8;
const MAX_PASSWORD_BYTES = 72;

function getUtf8ByteLength(text) {
  return new TextEncoder().encode(text).length;
}

export function AccountSettingsModal({ onClose }) {
  const { user, updateOwnProfile, changeOwnPassword } = useAuth();
  const [activeTab, setActiveTab] = useState('profile');

  // Profile form state
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [profileCurrentPassword, setProfileCurrentPassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileFieldErrors, setProfileFieldErrors] = useState({});

  // Password form state (never persisted to storage)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordFieldErrors, setPasswordFieldErrors] = useState({});

  const normalizedInitialEmail = String(user?.email || '').trim().toLowerCase();
  const normalizedEmailInput = email.trim().toLowerCase();
  const isEmailChanged = normalizedEmailInput !== normalizedInitialEmail;

  async function handleProfileSubmit(event) {
    event.preventDefault();
    setProfileError('');
    setProfileSuccess('');
    setProfileFieldErrors({});

    const trimmedName = name.trim();
    const errors = {};
    if (!trimmedName) {
      errors.name = ['Name is required.'];
    } else if (trimmedName.length > 120) {
      errors.name = ['Name must not exceed 120 characters.'];
    }

    if (!normalizedEmailInput) {
      errors.email = ['Email is required.'];
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmailInput)) {
      errors.email = ['Please enter a valid email address.'];
    }

    if (isEmailChanged && !profileCurrentPassword) {
      errors.currentPassword = ['Current password is required to change your email address.'];
    }

    const nameChanged = trimmedName !== (user?.name || '').trim();
    if (!nameChanged && !isEmailChanged && Object.keys(errors).length === 0) {
      setProfileError('Change your name or email before saving.');
      return;
    }

    if (Object.keys(errors).length > 0) {
      setProfileFieldErrors(errors);
      setProfileError('Please review the highlighted fields.');
      return;
    }

    const payload = {};
    if (nameChanged) payload.name = trimmedName;
    if (isEmailChanged) {
      payload.email = normalizedEmailInput;
      payload.currentPassword = profileCurrentPassword;
    }

    setProfileSaving(true);
    try {
      await updateOwnProfile(payload);
      setProfileCurrentPassword('');
      setProfileSuccess('Your profile has been updated.');
    } catch (err) {
      setProfileError(err?.message || 'Unable to update profile.');
      setProfileFieldErrors(err?.fieldErrors || {});
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
    setPasswordFieldErrors({});

    const errors = {};
    if (!currentPassword) {
      errors.currentPassword = ['Current password is required.'];
    }
    if (!newPassword) {
      errors.newPassword = ['New password is required.'];
    } else if (newPassword.length < MIN_PASSWORD_CHARS) {
      errors.newPassword = [`Password must be at least ${MIN_PASSWORD_CHARS} characters.`];
    } else if (getUtf8ByteLength(newPassword) > MAX_PASSWORD_BYTES) {
      errors.newPassword = [`Password must not exceed ${MAX_PASSWORD_BYTES} bytes.`];
    }
    if (confirmPassword !== newPassword) {
      errors.confirmPassword = ['Password confirmation does not match new password.'];
    }

    if (Object.keys(errors).length > 0) {
      setPasswordFieldErrors(errors);
      setPasswordError('Please fix the password fields below.');
      return;
    }

    setPasswordSaving(true);
    try {
      await changeOwnPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess('Your password has been updated.');
    } catch (err) {
      setPasswordError(err?.message || 'Unable to change password.');
      setPasswordFieldErrors(err?.fieldErrors || {});
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-settings-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 id="account-settings-title" className="text-lg font-semibold text-slate-900">
              Account Settings
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Manage your personal profile and password for {user?.email}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account settings"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 flex gap-2 border-b border-slate-200 pb-3" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => setActiveTab('profile')}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              activeTab === 'profile'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Profile
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'password'}
            onClick={() => setActiveTab('password')}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              activeTab === 'password'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Password
          </button>
        </div>

        {activeTab === 'profile' ? (
          <form onSubmit={handleProfileSubmit} noValidate className="mt-4 space-y-4">
            {profileSuccess && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
              >
                {profileSuccess}
              </div>
            )}
            {profileError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {profileError}
              </div>
            )}

            <FormField
              id="settings-name"
              label="Full name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={profileSaving}
              error={profileFieldErrors.name?.[0]}
            />

            <FormField
              id="settings-email"
              label="Email address"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={profileSaving}
              error={profileFieldErrors.email?.[0]}
            />

            {isEmailChanged && (
              <FormField
                id="settings-profile-current-password"
                label="Current password (required to change email)"
                type="password"
                required
                autoComplete="current-password"
                value={profileCurrentPassword}
                onChange={(e) => setProfileCurrentPassword(e.target.value)}
                disabled={profileSaving}
                error={profileFieldErrors.currentPassword?.[0]}
              />
            )}

            <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={profileSaving}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={profileSaving}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {profileSaving ? 'Saving...' : 'Save profile'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handlePasswordSubmit} noValidate className="mt-4 space-y-4">
            {passwordSuccess && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
              >
                {passwordSuccess}
              </div>
            )}
            {passwordError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {passwordError}
              </div>
            )}

            <FormField
              id="settings-current-password"
              label="Current password"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              disabled={passwordSaving}
              error={passwordFieldErrors.currentPassword?.[0]}
            />

            <FormField
              id="settings-new-password"
              label="New password (min 8 characters)"
              type="password"
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={passwordSaving}
              error={passwordFieldErrors.newPassword?.[0]}
            />

            <FormField
              id="settings-confirm-password"
              label="Confirm new password"
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={passwordSaving}
              error={passwordFieldErrors.confirmPassword?.[0]}
            />

            <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={passwordSaving}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={passwordSaving}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {passwordSaving ? 'Updating...' : 'Update password'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
