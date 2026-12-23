import React from 'react';

// Five stars, either read-only (value may be fractional) or a radio
// group for picking a rating (onChange set).
export default function StarRating({ value = 0, onChange = null, label = 'Rating' }) {
  const stars = [1, 2, 3, 4, 5];

  if (!onChange) {
    const rounded = Math.round(value);
    return (
      <span className="star-rating" role="img" aria-label={`${label}: ${value} out of 5`}>
        {stars.map((star) => (
          <span key={star} aria-hidden="true" className={star <= rounded ? 'star star-filled' : 'star'}>
            {star <= rounded ? '★' : '☆'}
          </span>
        ))}
      </span>
    );
  }

  return (
    <span className="star-rating star-rating-input" role="radiogroup" aria-label={label}>
      {stars.map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} star${star > 1 ? 's' : ''}`}
          className={star <= value ? 'star star-filled' : 'star'}
          onClick={() => onChange(star)}
        >
          <span aria-hidden="true">{star <= value ? '★' : '☆'}</span>
        </button>
      ))}
    </span>
  );
}
