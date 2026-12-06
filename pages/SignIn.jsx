import React, { useRef, useState } from 'react';
import { supabase } from '../services/supabase';
import './SignIn.css';

function friendlyAuthError(authError) {
  const message = String(authError?.message || '');
  const status = Number(authError?.status);
  if (/invalid login credentials/i.test(message)) {
    return 'The email address or password is incorrect. Check your details and try again.';
  }
  if (/email not confirmed/i.test(message)) {
    return 'This account’s email address has not been confirmed. Contact your facility administrator.';
  }
  if (/too many requests|rate limit/i.test(message) || status === 429) {
    return 'There have been too many requests. Wait a moment and try again.';
  }
  if (/failed to fetch|network|fetch|timeout/i.test(message)) {
    return 'We could not reach the sign-in service. Check your internet connection and try again.';
  }
  if (/expired|invalid.*(token|session)|token.*(expired|invalid)/i.test(message)) {
    return 'This recovery link or session is no longer valid. Request a new password reset link.';
  }
  if (status >= 500) {
    return 'The sign-in service is temporarily unavailable. Please try again shortly.';
  }
  return 'We could not complete your request. Please try again or contact your facility administrator.';
}

function HealthcareMark() {
  return (
    <span className="aopd-login-health-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48">
        <circle cx="24" cy="24" r="23" fill="white" />
        <path d="M21 11h6v10h10v6H27v10h-6V27H11v-6h10z" fill="#0871df" />
        <path d="M10 31c4 1 7 4 9 9-5-1-8-4-9-9Zm28 0c-4 1-7 4-9 9 5-1 8-4 9-9Z" fill="#1bb67b" />
      </svg>
    </span>
  );
}

function ClinicIllustration() {
  return (
    <svg className="aopd-clinic-illustration" viewBox="0 0 640 310" role="img" aria-label="Illustration of a community health center">
      <defs>
        <linearGradient id="clinic-sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#8acbff" />
          <stop offset="1" stopColor="#e9f7ff" />
        </linearGradient>
        <linearGradient id="clinic-building" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#dfeefa" />
        </linearGradient>
      </defs>
      <rect width="640" height="310" rx="20" fill="url(#clinic-sky)" />
      <circle cx="526" cy="56" r="28" fill="#ffe89a" opacity=".92" />
      <path d="M0 145c80-52 147-40 223-9 76-55 146-37 221-2 69-30 128-17 196 8v108H0z" fill="#bce6cf" />
      <path d="m76 139 96-69 99 69v129H76z" fill="#f3f8fc" stroke="#92b9d7" strokeWidth="5" />
      <path d="m62 141 110-81 111 81H62z" fill="#eef5fb" stroke="#548bb7" strokeWidth="6" />
      <path d="M125 111h92v-16h-92z" fill="#0c5ba9" />
      <path d="M165 99v24m-12-12h24" stroke="white" strokeWidth="5" strokeLinecap="round" />
      <rect x="97" y="158" width="48" height="45" rx="4" fill="#a9ddfa" stroke="#5b94bd" strokeWidth="4" />
      <rect x="185" y="158" width="48" height="45" rx="4" fill="#a9ddfa" stroke="#5b94bd" strokeWidth="4" />
      <path d="M97 180h48m-24-22v45m64-23h48m-24-22v45" stroke="#fff" strokeWidth="4" />
      <rect x="149" y="205" width="47" height="63" rx="3" fill="#2876a8" />
      <path d="M172 205v63" stroke="#d7efff" strokeWidth="3" />
      <path d="M260 156h280v111H260z" fill="url(#clinic-building)" stroke="#82acd0" strokeWidth="5" />
      <path d="m242 158 156-70 162 70H242z" fill="#f7fbff" stroke="#5a91bd" strokeWidth="6" />
      <rect x="329" y="109" width="143" height="39" rx="5" fill="#fff" stroke="#b8d7ef" strokeWidth="3" />
      <path d="M352 118h10v10h10v10h-10v10h-10v-10h-10v-10h10z" fill="#0871df" transform="translate(0 -5) scale(.8)" />
      <path d="M381 122h75m-75 11h60" stroke="#15518b" strokeWidth="5" strokeLinecap="round" />
      <rect x="284" y="177" width="49" height="43" rx="3" fill="#a9ddfa" stroke="#5b94bd" strokeWidth="4" />
      <rect x="352" y="177" width="49" height="43" rx="3" fill="#a9ddfa" stroke="#5b94bd" strokeWidth="4" />
      <rect x="420" y="177" width="49" height="43" rx="3" fill="#a9ddfa" stroke="#5b94bd" strokeWidth="4" />
      <path d="M284 198h49m-25-21v43m44-22h49m-25-21v43m44-22h49m-25-21v43" stroke="#fff" strokeWidth="3" />
      <path d="M0 263c110-24 204 2 300 18 115 19 211 9 340-26v55H0z" fill="#26b991" />
      <path d="M0 280c114-21 193 7 295 20 121 15 220 0 345-30v40H0z" fill="#1683e8" />
      <g fill="#31875c">
        <circle cx="39" cy="182" r="31" /><circle cx="579" cy="176" r="36" /><circle cx="535" cy="199" r="25" />
      </g>
      <g fill="#4aab70">
        <circle cx="20" cy="210" r="24" /><circle cx="605" cy="207" r="26" />
      </g>
      <g stroke="#765c45" strokeWidth="7" strokeLinecap="round">
        <path d="M39 201v52m540-62v63m-44-44v39" />
      </g>
    </svg>
  );
}

function EyeIcon({ visible }) {
  return visible ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.7" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m3 3 18 18M10.6 6.2A10.7 10.7 0 0 1 12 6c6.3 0 9.5 6 9.5 6a16 16 0 0 1-3.1 3.7M6.2 6.3A16 16 0 0 0 2.5 12s3.2 6 9.5 6c.8 0 1.5-.1 2.2-.3" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

function TrendIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18 9 12l4 4 8-9m-6 0h6v6" /></svg>;
}

function ShieldIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.6 2.9 8.1 7 10 4.1-1.9 7-5.4 7-10V6z" /><path d="m9 12 2 2 4-4" /></svg>;
}

function HeartIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.6c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11A4.6 4.6 0 0 1 12 6.1a4.6 4.6 0 0 1 8.8 2.5Z" /><path d="M4 12h4l2-4 3.2 8 2-4H20" /></svg>;
}

export default function SignIn({
  recoveryMode = false,
  onRecoveryComplete,
  onLoginSuccess,
  resetNotice = '',
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [formMode, setFormMode] = useState('signIn');
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const submittingRef = useRef(false);

  function validateEmail() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return 'Enter your email address.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Enter a valid email address, such as name@facility.org.';
    }
    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current) return;

    setError('');
    setNotice('');
    const emailError = validateEmail();
    if (emailError && !recoveryMode) {
      setError(emailError);
      return;
    }
    if (!supabase) {
      setError('The sign-in service is unavailable. Contact your system administrator.');
      return;
    }
    if (recoveryMode && passwordUpdated) {
      submittingRef.current = true;
      setSubmitting(true);
      try {
        await onRecoveryComplete();
      } catch {
        setError('Your password was updated, but this recovery session could not be closed. Please try again.');
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
      return;
    }

    if (recoveryMode) {
      if (password.length < 8) {
        setError('Choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('The passwords do not match. Check both fields and try again.');
        return;
      }
    } else if (formMode === 'signIn' && !password) {
      setError('Enter your password.');
      return;
    } else if (formMode === 'createAccount' && password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    } else if (formMode === 'createAccount' && password !== confirmPassword) {
      setError('The passwords do not match. Check both fields and try again.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (recoveryMode) {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        setPasswordUpdated(true);
        setNotice('Your password has been updated. Continue to return to sign in.');
        return;
      }

      if (formMode === 'reset') {
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
        if (resetError) throw resetError;
        setNotice('If an account exists for that email address, password reset instructions have been sent.');
        return;
      }

      if (formMode === 'createAccount') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${window.location.pathname}`,
          },
        });
        if (signUpError) throw signUpError;
        if (data.session) {
          onLoginSuccess?.();
        } else {
          setNotice('Your account was created. Confirm your email, then sign in to register a health facility or accept an invitation.');
        }
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) throw signInError;
      onLoginSuccess?.();
    } catch (authError) {
      setError(friendlyAuthError(authError));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const isResetRequest = formMode === 'reset' && !recoveryMode;
  const isCreateAccount = formMode === 'createAccount' && !recoveryMode;

  return (
    <main className="aopd-auth-screen aopd-signin-page">
      <div className="aopd-signin-layout">
        <section className="aopd-signin-branding" aria-label="Buta Bedaso Health Center">
          <div className="aopd-signin-brand-lockup">
            <HealthcareMark />
            <p className="aopd-signin-overline">HEALTH FACILITY REPORTING</p>
            <h1>OPD Monthly Reporting System</h1>
            <p className="aopd-signin-subtitle">Secure Access to Outpatient Reporting and Management</p>
          </div>
          <ClinicIllustration />
          <div className="aopd-signin-values">
            <div><TrendIcon /><span>Better Data<strong>Better Care</strong></span></div>
            <div><ShieldIcon /><span>Quality<strong>Health Services</strong></span></div>
            <div><HeartIcon /><span>Healthy Community<strong>Our Goal</strong></span></div>
          </div>
        </section>

        <section className="aopd-signin-form-card" aria-labelledby="aopd-signin-heading">
          <div className="aopd-auth-form-heading">
            <h2 id="aopd-signin-heading">
              {recoveryMode
                ? 'Set a new password'
                : isResetRequest
                  ? 'Reset your password'
                  : isCreateAccount
                    ? 'Create your account'
                  : 'Welcome Back'}
            </h2>
            <p>
              {recoveryMode
                ? 'Choose a new password for your account.'
                : isResetRequest
                  ? 'Enter your account email address to receive password reset instructions.'
                  : isCreateAccount
                    ? 'Create an account to request a new facility or accept a facility invitation.'
                  : 'Sign in to access the OPD reporting system.'}
            </p>
          </div>

          {resetNotice && !recoveryMode && (
            <p className="aopd-auth-notice" role="status">{resetNotice}</p>
          )}

          <form
            className="aopd-auth-form"
            onSubmit={handleSubmit}
            aria-describedby={error ? 'aopd-login-error' : undefined}
            noValidate
          >
            {!recoveryMode && (
              <>
                <label htmlFor="aopd-email">Email address</label>
                <div className="aopd-auth-input-wrap">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m4 7 8 6 8-6" />
                  </svg>
                  <input
                    id="aopd-email"
                    type="email"
                    autoComplete="username"
                    placeholder="Enter your email address"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    disabled={submitting}
                  />
                </div>
              </>
            )}

            {recoveryMode && (
              <>
                <label htmlFor="aopd-password">New password</label>
                <div className="aopd-auth-input-wrap">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="4" y="10" width="16" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
                  </svg>
                  <input
                    id="aopd-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    disabled={submitting || passwordUpdated}
                  />
                </div>
                <label htmlFor="aopd-confirm-password">Confirm new password</label>
                <div className="aopd-auth-input-wrap">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="4" y="10" width="16" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
                  </svg>
                  <input
                    id="aopd-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Enter your new password again"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                    disabled={submitting || passwordUpdated}
                  />
                  <button
                    type="button"
                    className="aopd-auth-show-password"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    disabled={submitting || passwordUpdated}
                  >
                    <EyeIcon visible={showPassword} />
                  </button>
                </div>
              </>
            )}

            {!recoveryMode && !isResetRequest && (
              <>
                <label htmlFor="aopd-password">Password</label>
                <div className="aopd-auth-input-wrap">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="4" y="10" width="16" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
                  </svg>
                  <input
                    id="aopd-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    className="aopd-auth-show-password"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    disabled={submitting}
                  >
                    <EyeIcon visible={showPassword} />
                  </button>
                </div>
              </>
            )}
            {isCreateAccount && (
              <>
                <label htmlFor="aopd-confirm-password">Confirm password</label>
                <div className="aopd-auth-input-wrap">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="4" y="10" width="16" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
                  </svg>
                  <input
                    id="aopd-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Enter your password again"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                    disabled={submitting}
                  />
                </div>
              </>
            )}

            {error && (
              <p className="aopd-auth-error" id="aopd-login-error" role="alert">
                {error}
              </p>
            )}
            {notice && !recoveryMode && !resetNotice && (
              <p className="aopd-auth-notice" role="status">{notice}</p>
            )}
            {recoveryMode && notice && (
              <p className="aopd-auth-notice" role="status">{notice}</p>
            )}
            <div className="aopd-auth-submit-wrap">
              <button className="aopd-auth-button" type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="aopd-auth-spinner" aria-hidden="true" />
                    {recoveryMode ? 'Updating password…' : isResetRequest ? 'Sending instructions…' : isCreateAccount ? 'Creating account…' : 'Signing in…'}
                  </>
                ) : recoveryMode ? (
                  passwordUpdated ? 'Continue to sign in' : 'Update password'
                ) : isResetRequest ? (
                  'Send reset instructions'
                ) : isCreateAccount ? (
                  'Create account'
                ) : (
                  <>Sign In <span aria-hidden="true">→</span></>
                )}
              </button>
              <span className="aopd-auth-button-glow" aria-hidden="true" />
            </div>
          </form>

          {!recoveryMode && (
            <div className="aopd-auth-form-links">
              {isResetRequest || isCreateAccount ? (
                <button
                  type="button"
                  className="aopd-auth-text-link"
                  onClick={() => {
                    setFormMode('signIn');
                    setError('');
                    setNotice('');
                  }}
                  disabled={submitting}
                >
                  Return to sign in
                </button>
              ) : (
                <button
                  type="button"
                  className="aopd-auth-text-link"
                  onClick={() => {
                    setFormMode('reset');
                    setError('');
                    setNotice('');
                  }}
                  disabled={submitting}
                >
                  Forgot Password?
                </button>
              )}
              {!isResetRequest && !isCreateAccount && (
                <button
                  type="button"
                  className="aopd-auth-text-link"
                  onClick={() => {
                    setFormMode('createAccount');
                    setError('');
                    setNotice('');
                  }}
                  disabled={submitting}
                >
                  Create an account
                </button>
              )}
            </div>
          )}

          <div className="aopd-login-trust-note">
            <span className="aopd-login-lock" aria-hidden="true">
              <ShieldIcon />
            </span>
            <span><strong>Authorized Users Only</strong></span>
          </div>
          {isCreateAccount && (
            <p className="aopd-auth-admin-note">
              Creating an account does not grant access to any facility. You must receive an approved facility membership.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
