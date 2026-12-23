import React from 'react';

// Values match the backend `sort` param on GET /api/products.
export default function SortSelect({ id, value, onChange }) {
  return (
    <label className="sort-filter" htmlFor={id}>
      <span>Sort by</span>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="newest">Newest first</option>
        <option value="price_asc">Price: low to high</option>
        <option value="price_desc">Price: high to low</option>
      </select>
    </label>
  );
}
