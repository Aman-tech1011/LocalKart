import React from 'react';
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
  return (
    <div className="signin-page">
      <div className="signin-card">
        <div className="signin-logo">
          <img src="/logo.png" alt="LocalKart logo" />
        </div>
        <h2 className="signin-title">LocalKart</h2>
        <form className="signin-form" onSubmit={onSubmit}>
          <div className="signin-fields">
            {isRegister && (
              <>
                <input
                  placeholder="Full name"
                  type="text"
                  name="name"
                  autoComplete="name"
                  value={formData.name}
                  onChange={onChange}
                  required
                />
                <input
                  placeholder="College"
                  type="text"
                  name="college"
                  autoComplete="organization"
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
              autoComplete="email"
              value={formData.email}
              onChange={onChange}
              required
            />
            <input
              placeholder="Password"
              type="password"
              name="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={formData.password}
              onChange={onChange}
              required
            />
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
