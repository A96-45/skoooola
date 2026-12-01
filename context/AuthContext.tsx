import { router } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import {
  clearLocalSession,
  createLocalAccount,
  getLocalSession,
  LocalRole,
  LocalUser,
  signInLocalAccount,
} from '../services/LocalDatabase';

export type Role = LocalRole | null;

interface AuthContextType {
  user: LocalUser | null;
  role: Role;
  loading: boolean;
  signIn: (email: string, password: string, role: LocalRole) => Promise<void>;
  signUp: (name: string, email: string, password: string, role: LocalRole) => Promise<void>;
  signOut: () => Promise<void>;
  pin: string | null;
  savePin: (pin: string) => Promise<void>;
  clearPin: () => Promise<void>;
  setActiveRole: (role: Role) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LocalUser | null>(null);
  const [role, setRole] = useState<Role>(null);
  const [loading, setLoading] = useState(true);
  const [pin, setPin] = useState<string | null>(null);

  useEffect(() => {
    getLocalSession()
      .then((sessionUser) => {
        setUser(sessionUser);
        setRole(sessionUser?.role ?? null);
      })
      .catch((error) => {
        console.error('Could not open the local database:', error);
      })
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (email: string, password: string, selectedRole: LocalRole) => {
    const signedInUser = await signInLocalAccount(email, password, selectedRole);
    setUser(signedInUser);
    setRole(signedInUser.role);
    router.replace(selectedRole === 'student' ? '/student/dashboard' : '/lecturer/dashboard');
  }, []);

  const signUp = useCallback(async (
    name: string,
    email: string,
    password: string,
    selectedRole: LocalRole,
  ) => {
    const createdUser = await createLocalAccount({ name, email, password, role: selectedRole });
    setUser(createdUser);
    setRole(createdUser.role);
    router.replace(selectedRole === 'student' ? '/student/dashboard' : '/lecturer/dashboard');
  }, []);

  const signOut = async () => {
    try {
      await clearLocalSession();
      setUser(null);
      setRole(null);
      router.replace('/welcome');
    } catch (error) {
      console.error('Error signing out:', error);
      Alert.alert('Error', 'Failed to sign out. Please try again.');
    }
  };

  const savePin = async (newPin: string) => setPin(newPin);
  const clearPin = async () => setPin(null);

  return (
    <AuthContext.Provider
      value={{ user, role, loading, signIn, signUp, signOut, pin, savePin, clearPin, setActiveRole: setRole }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
