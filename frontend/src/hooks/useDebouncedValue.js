import { useCallback, useEffect, useRef, useState } from 'react';

export function useDebouncedValue(value, delayMs = 350) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

/**
 * Manage search input + debounced query state, firing `onCommitted` in the same
 * React batch as the committed query change so pagination resets without stale fetches.
 */
export function useDebouncedSearch(delayMs = 300, onCommitted = null) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const lastCommittedRef = useRef('');
  const onCommittedRef = useRef(onCommitted);
  onCommittedRef.current = onCommitted;

  useEffect(() => {
    if (searchInput === lastCommittedRef.current) {
      return undefined;
    }
    const timer = setTimeout(() => {
      lastCommittedRef.current = searchInput;
      setDebouncedQuery(searchInput);
      onCommittedRef.current?.(searchInput);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [searchInput, delayMs]);

  const clearSearch = useCallback(() => {
    lastCommittedRef.current = '';
    setSearchInput('');
    setDebouncedQuery('');
  }, []);

  return { searchInput, setSearchInput, debouncedQuery, clearSearch };
}
