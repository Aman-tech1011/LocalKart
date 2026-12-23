import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../api/axios';
import MarketplaceImage from '../components/MarketplaceImage';

const formatPrice = (price) => `₹${Number(price || 0).toLocaleString('en-IN')}`;

const CATEGORIES = [
  'Mobiles', 'Laptops', 'Audio', 'Accessories', 'Books', 'Cycles',
  'Furniture', 'Study Materials', 'Gadgets', 'Electronics', 'Clothes', 'Others',
];
const CONDITIONS = ['Like New', 'Excellent', 'Good', 'Average'];

function EditListingForm({ product, onSave, onCancel }) {
  const [form, setForm] = useState({
    title: product.title || '',
    description: product.description || '',
    category: product.category || 'Others',
    price: product.price ?? '',
    condition: product.condition || 'Good',
    location: product.location || '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const handleChange = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const response = await api.put(`/products/${product._id}`, {
        ...form,
        price: Number(form.price),
      });
      onSave(response.data.product);
    } catch (requestError) {
      setFormError(requestError.response?.data?.message || 'Could not save these changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="edit-listing-form" onSubmit={handleSubmit}>
      <label>
        Title
        <input name="title" value={form.title} onChange={handleChange} maxLength="100" required />
      </label>
      <label>
        Category
        <select name="category" value={form.category} onChange={handleChange}>
          {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
        </select>
      </label>
      <label>
        Price (₹)
        <input name="price" type="number" min="0" step="1" value={form.price} onChange={handleChange} required />
      </label>
      <label>
        Condition
        <select name="condition" value={form.condition} onChange={handleChange}>
          {CONDITIONS.map((condition) => <option key={condition}>{condition}</option>)}
        </select>
      </label>
      <label>
        Meetup area
        <input name="location" value={form.location} onChange={handleChange} maxLength="100" placeholder="e.g. Near library gate" />
      </label>
      <label className="edit-listing-description">
        Description
        <textarea name="description" rows="3" value={form.description} onChange={handleChange} maxLength="2000" required />
      </label>
      {formError && <p className="form-message error-message" role="alert">{formError}</p>}
      <div className="edit-listing-actions">
        <button className="btn btn-primary" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button className="btn btn-light" type="button" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function DashboardPage() {
  const location = useLocation();
  const [products, setProducts] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [confirmingSaleId, setConfirmingSaleId] = useState('');
  const [editingId, setEditingId] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      /** @type {[import('axios').AxiosResponse<import('../types').ProductDTO[]>, import('axios').AxiosResponse<import('../types').MessageDTO[]>]} */
      const [productResponse, purchaseResponse, messageResponse] = await Promise.all([
        api.get('/products/mine'),
        api.get('/users/me/purchases'),
        api.get('/messages'),
      ]);
      setProducts(productResponse.data);
      setPurchases(purchaseResponse.data);
      setMessages(messageResponse.data);
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load your dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const interval = window.setInterval(loadDashboard, 15000);
    window.addEventListener('focus', loadDashboard);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', loadDashboard);
    };
  }, [loadDashboard]);

  const updateStatus = async (product) => {
    setError('');
    setNotice('');
    try {
      const status = product.status === 'sold' ? 'active' : 'sold';
      await api.put(`/products/${product._id}`, { status });
      setProducts((current) => current.map((item) => item._id === product._id ? { ...item, status } : item));
      setNotice(status === 'sold' ? 'Listing marked as sold.' : 'Listing is live again.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update this listing.');
    }
  };

  const confirmSale = async (product) => {
    const buyerName = product.purchaseRequestedBy?.name || 'the buyer';
    if (!window.confirm(`Confirm that you sold "${product.title}" to ${buyerName}? This will mark the listing as sold and remove it from Buy.`)) return;

    setConfirmingSaleId(product._id);
    setError('');
    setNotice('');
    try {
      await api.post(`/products/${product._id}/confirm-sale`);
      setProducts((current) => current.map((item) => (
        item._id === product._id
          ? { ...item, status: 'sold', purchasedBy: item.purchaseRequestedBy, purchaseRequestedBy: null }
          : item
      )));
      setNotice(`Sale confirmed for "${product.title}". The listing is no longer visible to buyers.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not confirm this sale.');
    } finally {
      setConfirmingSaleId('');
    }
  };

  const deleteListing = async (product) => {
    if (!window.confirm(`Remove "${product.title}" from the marketplace?`)) return;
    setError('');
    try {
      await api.delete(`/products/${product._id}`);
      setProducts((current) => current.filter((item) => item._id !== product._id));
      setNotice('Listing removed.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not remove this listing.');
    }
  };

  if (loading) return <div className="empty-state">Loading your campus dashboard…</div>;

  const activeCount = products.filter((product) => product.status === 'active').length;
  const soldCount = products.filter((product) => product.status === 'sold').length;

  return (
    <div className="dashboard-page">
      <div className="dashboard-header">
        <div>
          <p className="eyebrow">Your campus account</p>
          <h1>My dashboard</h1>
          <p className="dashboard-subtitle">Manage listings and talk to students interested in your items.</p>
        </div>
        <div className="dashboard-actions">
          <Link className="btn btn-light" to="/messages">Messages</Link>
          <Link className="btn btn-primary" to="/sell">Sell</Link>
        </div>
      </div>

      {notice && <p className="form-message">{notice}</p>}
      {error && <p className="form-message error-message">{error}</p>}

      <div className="stats-grid">
        <div className="stat-card"><span>My listings</span><strong>{products.length}</strong></div>
        <div className="stat-card"><span>Live items</span><strong>{activeCount}</strong></div>
        <div className="stat-card"><span>Marked sold</span><strong>{soldCount}</strong></div>
        <div className="stat-card"><span>Messages</span><strong>{messages.length}</strong></div>
      </div>

      <section className="dashboard-listings">
        <div className="section-heading">
          <div><p className="eyebrow">Your items</p><h2>My listings</h2></div>
          <Link className="text-link" to="/messages">Open inbox →</Link>
        </div>

        {products.length ? (
          <div className="seller-listings">
            {products.map((product) => (
              <article className="seller-listing" key={product._id}>
                <MarketplaceImage
                  src={product.images?.[0]}
                  alt={product.title}
                  category={product.category}
                  title={product.title}
                  className="seller-listing-placeholder"
                />
                <div className="seller-listing-copy">
                  <span className={`status-chip ${product.status === 'sold' ? 'sold' : ''}`}>{product.status === 'sold' ? 'Sold' : product.purchaseRequestedBy ? 'Sale requested' : 'Live'}</span>
                  <h3><Link to={`/product/${product._id}`}>{product.title}</Link></h3>
                  <p>{product.category} · {product.condition} · {new Date(product.createdAt).toLocaleDateString()}</p>
                  {product.purchaseRequestedBy && <p className="purchase-request-note">{product.purchaseRequestedBy.name || 'A buyer'} says they bought this item.</p>}
                  <strong>{formatPrice(product.price)}</strong>
                </div>
                <div className="seller-listing-actions">
                  <Link className="btn btn-light" to={`/product/${product._id}`}>View</Link>
                  <button
                    className="btn btn-light"
                    onClick={() => setEditingId(editingId === product._id ? '' : product._id)}
                    aria-expanded={editingId === product._id}
                  >
                    Edit
                  </button>
                  {product.purchaseRequestedBy ? (
                    <button
                      className="btn btn-primary"
                      onClick={() => confirmSale(product)}
                      disabled={confirmingSaleId === product._id}
                    >
                      {confirmingSaleId === product._id ? 'Confirming…' : 'Confirm sale'}
                    </button>
                  ) : (
                    <button className="btn btn-light" onClick={() => updateStatus(product)}>
                      {product.status === 'sold' ? 'Relist' : 'Mark sold'}
                    </button>
                  )}
                  <button className="btn btn-danger-light" onClick={() => deleteListing(product)}>Remove</button>
                </div>
                {editingId === product._id && (
                  <EditListingForm
                    product={product}
                    onCancel={() => setEditingId('')}
                    onSave={(updated) => {
                      setProducts((current) => current.map((item) => (
                        item._id === updated._id ? { ...item, ...updated } : item
                      )));
                      setEditingId('');
                      setNotice('Listing updated.');
                    }}
                  />
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h3>Your first listing is one step away</h3>
            <p>Post a book, phone, laptop, cycle or anything useful to another student.</p>
            <Link className="btn btn-primary" to="/sell">Sell</Link>
          </div>
        )}
      </section>

      <section className="dashboard-listings">
        <div className="section-heading">
          <div><p className="eyebrow">Your buys</p><h2>My purchases</h2></div>
          <Link className="text-link" to="/buy">Browse listings →</Link>
        </div>

        {purchases.length ? (
          <div className="seller-listings">
            {purchases.map((product) => (
              <article className="seller-listing" key={product._id}>
                <MarketplaceImage
                  src={product.images?.[0]}
                  alt={product.title}
                  category={product.category}
                  title={product.title}
                  className="seller-listing-placeholder"
                />
                <div className="seller-listing-copy">
                  <span className={`status-chip ${product.purchaseState === 'purchased' ? 'sold' : ''}`}>
                    {product.purchaseState === 'purchased' ? 'Purchased' : 'Waiting for seller'}
                  </span>
                  <h3><Link to={`/product/${product._id}`}>{product.title}</Link></h3>
                  <p>
                    {product.category} · from {product.seller?.name || 'a student seller'}
                    {' · '}{new Date(product.updatedAt).toLocaleDateString()}
                  </p>
                  <strong>{formatPrice(product.price)}</strong>
                </div>
                <div className="seller-listing-actions">
                  <Link className="btn btn-light" to={`/product/${product._id}`}>
                    {product.purchaseState === 'purchased' ? 'View / review' : 'View'}
                  </Link>
                  {product.seller?._id && (
                    <Link className="btn btn-light" to={`/seller/${product.seller._id}`}>Seller</Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h3>Nothing bought yet</h3>
            <p>Items you buy or request will show up here with their status.</p>
            <Link className="btn btn-primary" to="/buy">Browse listings</Link>
          </div>
        )}
      </section>
    </div>
  );
}
