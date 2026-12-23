import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from './AuthContext';

const SavedContext = createContext({ savedIds: new Set(), toggleSaved: async () => {} });

// Which listings the signed-in user saved, shared by every product card
// so a heart toggled anywhere stays in sync everywhere.
export const SavedProvider = ({ children }) => {
  const { user } = useAuth();
  const [savedIds, setSavedIds] = useState(() => new Set());

  useEffect(() => {
    if (!user) {
      setSavedIds(new Set());
      return undefined;
    }
    let cancelled = false;
    api.get('/users/me/saved')
      .then((response) => {
        if (!cancelled) setSavedIds(new Set(response.data.map((product) => String(product._id))));
      })
      .catch(() => {
        // Hearts just start unsaved; toggling still talks to the API.
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const toggleSaved = useCallback(async (productId) => {
    const id = String(productId);
    const wasSaved = savedIds.has(id);
    // Optimistic: flip now, roll back if the request fails.
    setSavedIds((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(id);
      else next.add(id);
      return next;
    });
    try {
      if (wasSaved) await api.delete(`/users/me/saved/${id}`);
      else await api.post(`/users/me/saved/${id}`);
    } catch (error) {
      setSavedIds((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(id);
        else next.delete(id);
        return next;
      });
      throw error;
    }
  }, [savedIds]);

  return (
    <SavedContext.Provider value={{ savedIds, toggleSaved }}>
      {children}
    </SavedContext.Provider>
  );
};

export const useSaved = () => useContext(SavedContext);
