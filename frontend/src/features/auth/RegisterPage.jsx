import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import workspaceVisualImg from '../../assets/insyra-workspace-visual.jpg';
import { BrandMark } from '../../components/BrandMark.jsx';
import { FormField } from '../../components/FormField.jsx';
import { useAuth } from '../../hooks/useAuth.js';

export function RegisterPage() {
  const { register } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [registeredUser, setRegisteredUser] = useState(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = 'Request access — Insyra CRM';
    }
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage('');
    setFieldErrors({});

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail || !password) {
      setErrorMessage('Please fill in your name, email address, and password.');
      return;
    }
    if (password.length < 8) {
      setFieldErrors({ password: ['Password must be at least 8 characters.'] });
      return;
    }

    setSubmitting(true);
    try {
      const created = await register({
        name: trimmedName,
        email: trimmedEmail,
        password,
      });
      setRegisteredUser(created);
    } catch (err) {
      setErrorMessage(err.message || 'Registration could not be completed.');
      setFieldErrors(err.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-12">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-10 text-white lg:col-span-5 lg:flex">
        <img
          src={workspaceVisualImg}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-slate-950/60"
        />

        <div className="relative z-10">
          <Link to="/" className="inline-flex items-center gap-2.5 text-lg font-bold text-white">
            <BrandMark dark />
            <span>Insyra</span>
          </Link>
        </div>

        <div className="relative z-10 max-w-md space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
            Admin-Controlled Onboarding
          </p>
          <h2 className="text-2xl font-bold leading-snug text-white">
            Secure, role-scoped CRM onboarding for revenue teams.
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Every registration begins in Pending status until an Administrator approves the account
            and assigns its workspace role.
          </p>
        </div>
      </div>

      <div className="flex flex-col justify-center px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center justify-between">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-indigo-600"
            >
              <span aria-hidden="true">&larr;</span>
              <span>Back to Insyra</span>
            </Link>
            <div className="inline-flex items-center gap-2 lg:hidden">
              <BrandMark className="h-6 w-6" />
              <span className="text-sm font-bold text-slate-900">Insyra CRM</span>
            </div>
          </div>

          {registeredUser ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <p className="font-semibold">Registration submitted — Pending Admin approval</p>
                <p className="mt-1">
                  Your account ({registeredUser.email}) has been created with{' '}
                  <span className="font-semibold">{registeredUser.status}</span> status. An
                  administrator must approve your account and assign your role before you can sign
                  in.
                </p>
              </div>
              <Link
                to="/login"
                className="mt-6 block w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-center text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
              >
                Back to sign in
              </Link>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
              <div className="mb-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  Insyra CRM
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                  Request CRM access
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  New accounts start as <span className="font-medium text-slate-800">Pending</span>{' '}
                  and require Admin approval and role assignment before first sign-in.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <FormField
                  id="name"
                  label="Full name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Asha Patel"
                  autoComplete="name"
                  required
                  disabled={submitting}
                  error={fieldErrors.name?.[0]}
                />

                <FormField
                  id="email"
                  label="Work email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="asha@company.com"
                  autoComplete="email"
                  required
                  disabled={submitting}
                  error={fieldErrors.email?.[0]}
                />

                <FormField
                  id="password"
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  autoComplete="new-password"
                  required
                  disabled={submitting}
                  helpText="Use 8–72 characters."
                  error={fieldErrors.password?.[0]}
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Submitting request...' : 'Create account'}
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-slate-600">
                Already approved?{' '}
                <Link
                  to="/login"
                  className="font-semibold text-indigo-600 hover:text-indigo-700 focus:underline focus:outline-none"
                >
                  Sign in
                </Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
