import { useEffect, useState } from 'react';

// Delays a fast-changing value (search text, price slider) so server
// queries fire once the user pauses, not on every keystroke/step.
export default function useDebouncedValue(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
