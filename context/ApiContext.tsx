import React, { createContext, useContext, ReactNode } from 'react';
import * as api from '../services/apiClient';

type ApiContextType = typeof api;

const ApiContext = createContext<ApiContextType | null>(null);

export const ApiProvider = ({ children }: { children: ReactNode }) => {
  // In a real app this could switch between real and mock implementations.
  return <ApiContext.Provider value={api}>{children}</ApiContext.Provider>;
};

export const useApi = () => {
  const ctx = useContext(ApiContext);
  if (!ctx) {
    throw new Error('useApi must be used within an ApiProvider');
  }
  return ctx;
};
