import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';

export default function AdminPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [reports, setReports] = useState([]);
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const [statsRes, reportsRes] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/admin/reports'),
      ]);
      setStats(statsRes.data);
      setReports(reportsRes.data.reports || []);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Could not load the admin dashboard.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') load();
    else setIsLoading(false);
  }, [user, load]);

  if (user?.role !== 'admin') {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h2>Admin only</h2>
          <p>This page is for LocalKart admins.</p>
        </div>
      </div>
    );
  }

  const resolve = async (id) => {
    try {
      await api.patch(`/admin/reports/${id}/resolve`);
      setReports((current) => current.filter((report) => report._id !== id));
      setStats((current) => (current
        ? { ...current, openReports: Math.max(0, current.openReports - 1) }
        : current));
    } catch (error) {
      setMessage(error.response?.data?.message || 'Could not resolve that report.');
    }
  };

  const removeListing = async (productId) => {
    try {
      await api.delete(`/admin/products/${productId}`);
      setMessage('Listing removed.');
      load();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Could not remove that listing.');
    }
  };

  return (
    <div className="dashboard-page">
      <div className="section-heading">
        <h2>Admin dashboard</h2>
      </div>
      {message && <p className="form-message" role="alert">{message}</p>}
      {isLoading ? (
        <p>Loading…</p>
      ) : (
        <>
          {stats && (
            <div className="stat-grid">
              <div className="stat-card"><span>Users</span><strong>{stats.users}</strong></div>
              <div className="stat-card"><span>Listings</span><strong>{stats.listings}</strong></div>
              <div className="stat-card"><span>Active</span><strong>{stats.activeListings}</strong></div>
              <div className="stat-card"><span>Sold</span><strong>{stats.soldListings}</strong></div>
              <div className="stat-card"><span>Open reports</span><strong>{stats.openReports}</strong></div>
            </div>
          )}
          <h3>Open reports</h3>
          {reports.length === 0 ? (
            <p>No open reports. Campus is behaving.</p>
          ) : (
            <div className="dashboard-list">
              {reports.map((report) => (
                <div key={report._id} className="dashboard-item">
                  <div>
                    <strong>{report.reason}</strong>
                    <p>
                      {report.reporter?.name} reported {report.reportedUser?.name}
                      {report.product ? (
                        <>
                          {' '}on{' '}
                          <Link to={`/product/${report.product._id}`}>{report.product.title}</Link>
                        </>
                      ) : null}
                    </p>
                    <span className="field-hint">
                      {new Date(report.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="price-input-row">
                    {report.product && (
                      <button
                        type="button"
                        className="btn btn-light"
                        onClick={() => removeListing(report.product._id)}
                      >
                        Remove listing
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => resolve(report._id)}
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
