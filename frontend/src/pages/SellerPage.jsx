import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api/axios';
import ProductCard from '../components/ProductCard';
import StarRating from '../components/StarRating';

export default function SellerPage() {
  const { userId } = useParams();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    setError('');
    api.get(`/users/${userId}/profile`)
      .then((response) => {
        if (!cancelled) setProfile(response.data);
      })
      .catch((requestError) => {
        if (!cancelled) {
          setError(requestError.response?.status === 404
            ? 'This seller could not be found.'
            : 'Could not load this seller profile. Please try again.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (error) {
    return (
      <div className="empty-state">
        <p role="alert">{error}</p>
        <Link className="btn btn-primary" to="/buy">Browse listings</Link>
      </div>
    );
  }

  if (!profile) {
    return <p className="empty-state" role="status">Loading seller profile…</p>;
  }

  const { user, listings, reviews, averageRating, reviewCount } = profile;
  const memberSince = user.memberSince
    ? new Date(user.memberSince).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
    : null;

  return (
    <section className="seller-page">
      <header className="seller-header">
        <h1>{user.name}</h1>
        <p className="seller-meta">
          {user.college || 'Campus student'}
          {memberSince ? ` · Member since ${memberSince}` : ''}
        </p>
        {reviewCount > 0 ? (
          <p className="seller-rating">
            <StarRating value={averageRating} label="Average seller rating" />
            <strong>{averageRating}</strong>
            <span>({reviewCount} review{reviewCount === 1 ? '' : 's'})</span>
          </p>
        ) : (
          <p className="seller-meta">No reviews yet — be the first buyer to rate this seller.</p>
        )}
      </header>

      <h2>Listings by {user.name}</h2>
      {listings.length === 0 ? (
        <p className="empty-state">No active listings right now.</p>
      ) : (
        <div className="product-grid">
          {listings.map((product) => (
            <ProductCard key={product._id} product={product} />
          ))}
        </div>
      )}

      <h2>Reviews</h2>
      {reviews.length === 0 ? (
        <p className="empty-state">No reviews yet.</p>
      ) : (
        <ul className="review-list">
          {reviews.map((review) => (
            <li key={review._id} className="review-item">
              <div className="review-topline">
                <strong>{review.reviewer?.name || 'LocalKart buyer'}</strong>
                <StarRating value={review.rating} />
              </div>
              {review.product?.title && (
                <p className="review-product">Bought: {review.product.title}</p>
              )}
              {review.comment && <p>{review.comment}</p>}
              <p className="review-date">
                {new Date(review.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric', month: 'short', year: 'numeric',
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
