import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import 'react-native-url-polyfill/auto';

// Get the environment variables
const supabaseUrl = Constants.expoConfig?.extra?.SUPABASE_URL as string;
const supabaseAnonKey = Constants.expoConfig?.extra?.SUPABASE_ANON_KEY as string;

// SecureStore is a native module. Expo's route check runs this file in Node,
// where getValueWithKeyAsync does not exist and used to crash `expo start`.
const nativeSecureStore = Platform.OS === 'ios' || Platform.OS === 'android';

const ExpoSecureStoreAdapter = {
  getItem: async (key: string) => {
    try {
      if (nativeSecureStore) {
        return await SecureStore.getItemAsync(key);
      }
      return await AsyncStorage.getItem(key);
    } catch (error) {
      console.warn('Auth storage read failed:', error);
      return null;
    }
  },
  setItem: async (key: string, value: string) => {
    try {
      if (nativeSecureStore) {
        await SecureStore.setItemAsync(key, value);
        return;
      }
      await AsyncStorage.setItem(key, value);
    } catch (error) {
      console.warn('Auth storage write failed:', error);
    }
  },
  removeItem: async (key: string) => {
    try {
      if (nativeSecureStore) {
        await SecureStore.deleteItemAsync(key);
        return;
      }
      await AsyncStorage.removeItem(key);
    } catch (error) {
      console.warn('Auth storage delete failed:', error);
    }
  },
};

const supabaseConfig = {
  auth: {
    storage: ExpoSecureStoreAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
};

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Please check your configuration.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, supabaseConfig);
