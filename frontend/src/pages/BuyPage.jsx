import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import ProductCard from '../components/ProductCard';
import SortSelect from '../components/SortSelect';
import { useAuth } from '../context/AuthContext';
import useDebouncedValue from '../hooks/useDebouncedValue';

export default function BuyPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const productsRef = useRef([]);
  productsRef.current = products;
  const [selectedCategory, setSelectedCategory] = useState('');
  const [sort, setSort] = useState('newest');
  // null = no price cap; the slider only sends maxPrice once the
  // user pulls it below the highest price seen so far.
  const [maxPrice, setMaxPrice] = useState(null);
  const debouncedMaxPrice = useDebouncedValue(maxPrice);
  // Category pills and the slider ceiling come from everything seen
  // so far, so server-side filtering never makes options disappear.
  const [categories, setCategories] = useState([]);
  const [highestPrice, setHighestPrice] = useState(50000);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const search = searchParams.get('search')?.trim() || '';

  // Search, category, price and sort are applied by the server so
  // results cover every listing, not just the pages already loaded.
  const filterParams = {
    ...(user?.college && !import.meta.env.VITE_CAMPUS_NAME ? { college: user.college } : {}),
    ...(selectedCategory ? { category: selectedCategory } : {}),
    ...(search ? { search } : {}),
    ...(debouncedMaxPrice !== null ? { maxPrice: debouncedMaxPrice } : {}),
    ...(sort !== 'newest' ? { sort } : {}),
  };
  const filterKey = JSON.stringify(filterParams);
  const filterParamsRef = useRef(filterParams);
  filterParamsRef.current = filterParams;

  const noteSeenListings = (page) => {
    setCategories((prev) => [...new Set([...prev, ...page.map((p) => p.category).filter(Boolean)])].sort());
    setHighestPrice((prev) => Math.max(prev, ...page.map((p) => Number(p.price) || 0)));
  };

  useEffect(() => {
    let current = true;
    let fetching = false;
    // First fetch after a filter change replaces the list (back to
    // page 1); the 15s refresh after that merges page 1 with any
    // extra pages loaded via "Load more".
    let replaceNext = true;

    const loadProducts = async () => {
      if (fetching) return;
      fetching = true;

      try {
        /** @type {import('axios').AxiosResponse<import('../types').ProductDTO[]>} */
        const response = await api.get('/products', { params: filterParamsRef.current });
        if (current) {
          const page = response.data || [];
          noteSeenListings(page);
          if (replaceNext) {
            setProducts(page);
            setHasMore(response.headers?.['x-has-more'] === 'true');
          } else {
            const pageIds = new Set(page.map((product) => product._id));
            const extras = productsRef.current.filter((product) => !pageIds.has(product._id));
            setProducts([...page, ...extras]);
            if (!extras.length) setHasMore(response.headers?.['x-has-more'] === 'true');
          }
          replaceNext = false;
          setError('');
        }
      } catch (requestError) {
        console.error('Failed to load buy listings:', requestError);
        if (current) {
          setError(requestError.response?.data?.message || 'Could not load campus listings. Please try again.');
        }
      } finally {
        fetching = false;
        if (current) setLoading(false);
      }
    };

    loadProducts();
    const interval = window.setInterval(loadProducts, 15000);
    window.addEventListener('focus', loadProducts);

    return () => {
      current = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', loadProducts);
    };
    // filterKey captures every filter value; filterParamsRef carries
    // the same values into the fetch without retriggering the effect.
  }, [filterKey]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      /** @type {import('axios').AxiosResponse<import('../types').ProductDTO[]>} */
      const response = await api.get('/products', {
        params: { ...filterParamsRef.current, offset: productsRef.current.length },
      });
      const page = response.data || [];
      noteSeenListings(page);
      setProducts((prev) => {
        const ids = new Set(prev.map((product) => product._id));
        return [...prev, ...page.filter((product) => !ids.has(product._id))];
      });
      setHasMore(response.headers?.['x-has-more'] === 'true');
    } catch (requestError) {
      console.error('Failed to load more listings:', requestError);
      setError(requestError.response?.data?.message || 'Could not load more listings. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  const filtersActive = Boolean(selectedCategory || search || maxPrice !== null);

  return (
    <section className="buy-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Buy from students near you</p>
          <h1>Campus marketplace</h1>
        </div>
        <span className="listing-count">{products.length} {products.length === 1 ? 'item' : 'items'}</span>
      </div>

      {categories.length > 0 && (
        <div className="buy-filter-row">
          <div className="category-pills" aria-label="Filter by category">
            <button className={`pill${selectedCategory ? '' : ' active'}`} type="button" onClick={() => setSelectedCategory('')}>All</button>
            {categories.map((category) => (
              <button
                className={`pill${selectedCategory === category ? ' active' : ''}`}
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
          <SortSelect id="buy-sort" value={sort} onChange={setSort} />
          <label className="price-filter" htmlFor="buy-price-range">
            <span>Max price: ₹{(maxPrice ?? highestPrice).toLocaleString('en-IN')}</span>
            <input
              id="buy-price-range"
              type="range"
              min="500"
              max={highestPrice}
              step="500"
              value={Math.min(maxPrice ?? highestPrice, highestPrice)}
              onChange={(event) => setMaxPrice(Number(event.target.value))}
            />
          </label>
        </div>
      )}

      <div className="product-grid buy-product-grid">
        {loading ? (
          <div className="empty-state">Loading campus products...</div>
        ) : error ? (
          <div className="empty-state">{error}</div>
        ) : products.length ? (
          products.map((product) => (
            <ProductCard key={product._id || product.id} product={product} />
          ))
        ) : (
          <div className="empty-state">
            <h2>{filtersActive ? 'No products match these filters' : 'No products listed yet'}</h2>
            <p>{filtersActive ? 'Try another search or clear the filters.' : 'Student listings will appear here as soon as they are posted.'}</p>
            {filtersActive && (
              <button
                className="btn btn-light"
                type="button"
                onClick={() => {
                  setSelectedCategory('');
                  setMaxPrice(null);
                  setSearchParams({});
                }}
              >
                Clear filters
              </button>
            )}
            {!filtersActive && (
              <Link className="btn btn-primary" to={user ? '/sell' : '/login?next=%2Fsell'}>Sell the first item</Link>
            )}
          </div>
        )}
      </div>

      {hasMore && !loading && !error && (
        <div className="load-more-row">
          <button className="btn btn-light" type="button" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : 'Load more listings'}
          </button>
        </div>
      )}
    </section>
  );
}
