import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import ProductCard from '../components/ProductCard';
import { useSaved } from '../context/SavedContext';

export default function SavedPage() {
  const { savedIds } = useSaved();
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.get('/users/me/saved')
      .then((response) => {
        if (!cancelled) setProducts(response.data);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load your saved listings. Please try again.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Unsaving from a card removes it here too, without a refetch.
  const visible = (products || []).filter((product) => savedIds.has(String(product._id)));

  return (
    <section className="saved-page">
      <h1>Saved listings</h1>
      <p>We will notify you here if the price of a saved listing drops.</p>
      {error && <p className="empty-state" role="alert">{error}</p>}
      {!error && products === null && (
        <p className="empty-state" role="status">Loading your saved listings…</p>
      )}
      {!error && products !== null && visible.length === 0 && (
        <div className="empty-state">
          <p>You have not saved any listings yet.</p>
          <Link className="btn btn-primary" to="/buy">Browse listings</Link>
        </div>
      )}
      {visible.length > 0 && (
        <div className="product-grid">
          {visible.map((product) => (
            <ProductCard key={product._id} product={product} />
          ))}
        </div>
      )}
    </section>
  );
}
