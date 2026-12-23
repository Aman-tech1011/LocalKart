import React from 'react';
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

  const handleSave = () => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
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
        type="button"
        className={`save-button${isSaved ? ' save-button-active' : ''}`}
        aria-pressed={isSaved}
        aria-label={isSaved ? `Remove ${product.title} from saved listings` : `Save ${product.title} for later`}
        onClick={handleSave}
      >
        <span aria-hidden="true">{isSaved ? '♥' : '♡'}</span>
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
