import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { supabase } from '../services/supabaseClient';

// Initialize WebBrowser for OAuth
WebBrowser.maybeCompleteAuthSession();

export type Role = 'student' | 'lecturer' | null;

interface AuthContextType {
  user: any;
  role: Role;
  loading: boolean;
  signOut: () => Promise<void>;
  pin: string | null;
  savePin: (pin: string) => Promise<void>;
  clearPin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [role, setRole] = useState<Role>(null);
  const [loading, setLoading] = useState(true);
  const [pin, setPin] = useState<string | null>(null);

  const checkUser = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      setUser(session?.user ?? null);
      const storedRole = await SecureStore.getItemAsync('userRole');
      setRole(storedRole as Role);
      setLoading(false);
    } catch (error) {
      console.error('Error checking user:', error);
      setLoading(false);
    }
  };

  useEffect(() => {
    checkUser();
    
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN') {
        setUser(session?.user ?? null);
        const storedRole = await SecureStore.getItemAsync('userRole');
        if (storedRole) {
          setRole(storedRole as Role);
          if (storedRole === 'student') {
            router.replace('/student/dashboard');
          } else if (storedRole === 'lecturer') {
            router.replace('/(lecturer)/dashboard');
          }
        }
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        setRole(null);
        router.replace('/welcome');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
      await SecureStore.deleteItemAsync('userRole');
      await clearPin();
      setUser(null);
      setRole(null);
      router.replace('/welcome');
    } catch (error: any) {
      console.error('Error signing out:', error.message);
      Alert.alert('Error', 'Failed to sign out');
    }
  };

  const savePin = async (newPin: string) => {
    try {
      await SecureStore.setItemAsync('userPin', newPin);
      setPin(newPin);
    } catch (error: any) {
      console.error('Error saving PIN:', error.message);
      Alert.alert('Error', 'Failed to save PIN');
    }
  };

  const clearPin = async () => {
    try {
      await SecureStore.deleteItemAsync('userPin');
      setPin(null);
    } catch (error: any) {
      console.error('Error clearing PIN:', error.message);
      Alert.alert('Error', 'Failed to clear PIN');
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      role,
      loading,
      signOut,
      pin,
      savePin,
      clearPin,
    }}>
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
