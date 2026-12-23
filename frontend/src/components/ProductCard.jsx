import React, { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MarketplaceImage from './MarketplaceImage';
import { useAuth } from '../context/AuthContext';
import { useSaved } from '../context/SavedContext';

export default function ProductCard({ product, variant = 'default' }) {
  const imageUrl = product.images?.[0] || product.image;
  const sellerName = typeof product.seller === 'object' ? product.seller.name : 'LocalKart seller';
  const { user } = useAuth();
  const { savedIds, toggleSaved } = useSaved();
  const navigate = useNavigate();
  const productId = product._id || product.id;
  const isSaved = savedIds.has(String(productId));

  const likeRef = useRef(null);

  // Transitions.dev Like button: saving pops the heart and fires an
  // 8-dot burst, re-randomised each time so the spray never repeats.
  const burst = () => {
    const el = likeRef.current;
    if (!el) return;
    const dots = el.querySelectorAll('.t-like-particles i');
    dots.forEach((dot, i) => {
      const angle = (360 / dots.length) * i + (Math.random() * 2 - 1) * 16;
      const mag = 20 * (0.68 + Math.random() * 0.5);
      const rad = (angle * Math.PI) / 180;
      const style = dot.style;
      style.setProperty('--px', `${(Math.cos(rad) * mag).toFixed(2)}px`);
      style.setProperty('--py', `${(Math.sin(rad) * mag).toFixed(2)}px`);
      style.setProperty('--pdur', `calc(var(--like-particle-dur) * ${(0.78 + Math.random() * 0.44).toFixed(3)})`);
      style.setProperty('--pdelay', `${Math.round(Math.random() * 70)}ms`);
      style.setProperty('--p-end-scale', (0.35 + Math.random() * 0.4).toFixed(2));
      style.setProperty('--psize', (0.6 + Math.random() * 0.8).toFixed(2));
    });
    el.classList.remove('is-bursting');
    void el.offsetWidth;
    el.classList.add('is-bursting');
  };

  const handleSave = () => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    if (!isSaved) burst();
    toggleSaved(productId).catch(() => {
      // The heart already rolled back; nothing else to surface here.
    });
  };

  // React Bits SpotlightCard pattern: a soft glow follows the cursor.
  const handleSpotlight = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
  };

  return (
    <article
      className={`product-card${variant === 'rail' ? ' product-card-rail' : ''}`}
      onMouseMove={handleSpotlight}
    >
      <button
        ref={likeRef}
        type="button"
        className={`save-button t-like${isSaved ? ' save-button-active' : ''}`}
        data-liked={isSaved ? 'true' : 'false'}
        aria-pressed={isSaved}
        aria-label={isSaved ? `Remove ${product.title} from saved listings` : `Save ${product.title} for later`}
        onClick={handleSave}
      >
        <span className="t-like-icon" aria-hidden="true">
          <svg className="t-like-heart" width="18" height="18" viewBox="0 0 16 16" fill="none">
            <path
              d="M7.99511 3.42388C6.66221 1.8656 4.4395 1.44643 2.76947 2.87334C1.09944 4.30026 0.86432 6.68598 2.17581 8.3736C3.26622 9.77674 6.56619 12.7361 7.64774 13.6939C7.76874 13.801 7.82925 13.8546 7.89982 13.8757C7.96141 13.8941 8.02881 13.8941 8.0904 13.8757C8.16097 13.8546 8.22147 13.801 8.34248 13.6939C9.42403 12.7361 12.724 9.77674 13.8144 8.3736C15.1259 6.68598 14.9195 4.28525 13.2207 2.87334C11.522 1.46144 9.32801 1.8656 7.99511 3.42388Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className="t-like-particles" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => <i key={i} />)}
        </span>
      </button>
      <Link to={`/product/${product._id || product.id}`} aria-label={`View ${product.title}`}>
        <MarketplaceImage
          src={imageUrl}
          alt={product.title}
          category={product.category}
          title={product.title}
          className="product-image"
        />
      </Link>

      <div className="product-content">
        <div className="product-topline">
          <span className="product-category">{product.category}</span>
          <span className="product-condition">{product.condition}</span>
        </div>

        <h3><Link to={`/product/${product._id || product.id}`}>{product.title}</Link></h3>
        <p className="product-location">📍 {product.location || 'Campus area'}</p>
        <p className="product-description product-description-preview">{product.description}</p>

        <div className="product-footer">
          <div>
            <span className="price-label">Price</span>
            <strong>₹{Number(product.price || 0).toLocaleString('en-IN')}</strong>
          </div>
          <span className="seller-name">
            by {typeof product.seller === 'object' && product.seller._id ? (
              <Link to={`/seller/${product.seller._id}`}>{sellerName}</Link>
            ) : sellerName}
          </span>
        </div>
        <Link className="product-buy-link" to={`/product/${product._id || product.id}`}>
          Message {sellerName} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
}
