import React, { Suspense, lazy, useLayoutEffect } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import HomePage from './pages/HomePage';
// All non-home routes load on demand so the homepage (the LCP route) ships
// a smaller first bundle. Navbar still imports the socket client eagerly
// (unread badge), so socket.io-client stays in the main chunk by design.
const BuyPage = lazy(() => import('./pages/BuyPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const SellPage = lazy(() => import('./pages/SellPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ProductPage = lazy(() => import('./pages/ProductPage'));
const MessagesPage = lazy(() => import('./pages/MessagesPage'));
const SellerPage = lazy(() => import('./pages/SellerPage'));
const SavedPage = lazy(() => import('./pages/SavedPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
import { AuthProvider, useAuth } from './context/AuthContext';
import { SavedProvider } from './context/SavedContext';
import './styles.css';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="empty-state" role="status">Checking your session…</div>;
  }

  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  return children;
}

function App() {
  useLayoutEffect(() => {
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
    const syncTheme = (event) => {
      document.documentElement.dataset.theme = event.matches ? 'dark' : 'light';
    };

    syncTheme(colorScheme);
    colorScheme.addEventListener('change', syncTheme);
    return () => colorScheme.removeEventListener('change', syncTheme);
  }, []);

  return (
    <AuthProvider>
      <SavedProvider>
      <BrowserRouter>
        <div className="app-shell">
          <Navbar />
          <main className="page-container">
            <Suspense fallback={<div className="empty-state" role="status">Loading…</div>}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/buy" element={<BuyPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/sell" element={<RequireAuth><SellPage /></RequireAuth>} />
                <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
                <Route path="/saved" element={<RequireAuth><SavedPage /></RequireAuth>} />
                <Route path="/admin" element={<RequireAuth><AdminPage /></RequireAuth>} />
                <Route path="/product/:productId" element={<ProductPage />} />
                <Route path="/seller/:userId" element={<SellerPage />} />
                <Route path="/messages" element={<RequireAuth><MessagesPage /></RequireAuth>} />
                <Route path="/messages/:productId" element={<RequireAuth><MessagesPage /></RequireAuth>} />
                <Route path="/messages/:productId/:otherUserId" element={<RequireAuth><MessagesPage /></RequireAuth>} />
              </Routes>
            </Suspense>
          </main>
          <footer className="site-footer">
            <div className="footer-inner">
              <div className="footer-brand">
                <div className="brand-wrap">
                  <img className="brand-logo" src="/logo.png" alt="" aria-hidden="true" />
                  <span className="brand-name">LocalKart</span>
                </div>
                <p>
                  Affordable essentials, trusted deals, and a safer way to buy and sell
                  within your campus community.
                </p>
                <div className="footer-meta">
                  <span>Campus trusted</span>
                  <span>Verified listings</span>
                </div>
              </div>

              <div className="footer-column">
                <h3>Explore</h3>
                <Link to="/">Home</Link>
                <Link to="/buy">Buy</Link>
                <Link to="/sell">Sell</Link>
                <Link to="/dashboard">Dashboard</Link>
              </div>

              <div className="footer-column">
                <h3>Account</h3>
                <Link to="/login">Login</Link>
                <Link to="/messages">Messages</Link>
                <Link to="/forgot-password">Reset password</Link>
                <Link to="/dashboard">Profile</Link>
              </div>

              <div className="footer-column">
                <h3>Your campus</h3>
                <Link to="/saved">Saved listings</Link>
                <Link to="/sell">Sell an item</Link>
                <Link to="/buy">Browse listings</Link>
                <Link to="/login">Join LocalKart</Link>
              </div>
            </div>

            <div className="footer-bottom">
              <span>© {new Date().getFullYear()} LocalKart</span>
              <span>Built for campus communities</span>
            </div>
          </footer>
        </div>
      </BrowserRouter>
      </SavedProvider>
    </AuthProvider>
  );
}

export default App;
