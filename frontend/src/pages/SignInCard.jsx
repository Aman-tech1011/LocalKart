import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import './SignInCard.css';

// HextaUI SignIn1 design (21st.dev), adapted to plain CSS.
// Real wiring only: submits to LocalKart's /auth/login and
// /auth/register. Not ported from the demo: the Google button
// (LocalKart has no Google login) and the fake avatar row /
// "thousands of developers" line (invented social proof).
export default function SignInCard({
  isRegister,
  formData,
  onChange,
  onSubmit,
  isSubmitting,
  message,
  onToggleMode,
}) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="signin-page">
      <div className="signin-card">
        <div className="signin-logo">
          <img src="/logo.png" alt="LocalKart logo" />
        </div>
        <h2 className="signin-title">LocalKart</h2>
        <form className="signin-form" onSubmit={onSubmit} autoComplete="off">
          <div className="signin-fields">
            {isRegister && (
              <>
                <input
                  placeholder="Full name"
                  type="text"
                  name="name"
                  autoComplete="off"
                  value={formData.name}
                  onChange={onChange}
                  required
                />
                <input
                  placeholder="College"
                  type="text"
                  name="college"
                  autoComplete="off"
                  value={formData.college}
                  onChange={onChange}
                  required
                />
              </>
            )}
            <input
              placeholder="Email"
              type="email"
              name="email"
              autoComplete="off"
              value={formData.email}
              onChange={onChange}
              required
            />
            <div className="signin-password">
              <input
                placeholder="Password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete={isRegister ? 'new-password' : 'off'}
                value={formData.password}
                onChange={onChange}
                required
              />
              <button
                type="button"
                className="signin-eye"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                    <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                    <line x1="2" x2="22" y1="2" y2="22" />
                  </svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
            {message && <div className="signin-error" role="alert">{message}</div>}
          </div>
          <hr className="signin-divider" />
          <div>
            <button type="submit" className="signin-button" disabled={isSubmitting}>
              {isSubmitting
                ? 'Please wait...'
                : isRegister
                  ? 'Create account'
                  : 'Sign in'}
            </button>
            {!isRegister && (
              <div className="signin-forgot">
                <Link to="/forgot-password">Forgot password?</Link>
              </div>
            )}
            <div className="signin-switch">
              {isRegister ? 'Already have an account? ' : "Don't have an account? "}
              <button type="button" onClick={onToggleMode}>
                {isRegister ? 'Sign in' : "Sign up, it's free!"}
              </button>
            </div>
          </div>
        </form>
      </div>
      <div className="signin-foot">
        <p>
          Join <span>students</span> already buying and selling within
          their campus.
        </p>
      </div>
    </div>
  );
}
