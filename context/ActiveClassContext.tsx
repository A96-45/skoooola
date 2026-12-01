import React, { createContext, useContext, useState, ReactNode } from 'react';

type ActiveClassContextType = {
  activeClassId: string | null;
  setActiveClassId: (id: string) => void;
};

const ActiveClassContext = createContext<ActiveClassContextType | undefined>(undefined);

export const ActiveClassProvider = ({ children }: { children: ReactNode }) => {
  const [activeClassId, setActiveClassId] = useState<string | null>(null);
  return (
    <ActiveClassContext.Provider value={{ activeClassId, setActiveClassId }}>
      {children}
    </ActiveClassContext.Provider>
  );
};

export const useActiveClass = () => {
  const ctx = useContext(ActiveClassContext);
  if (!ctx) throw new Error('useActiveClass must be used within ActiveClassProvider');
  return ctx;
};
