import Constants from 'expo-constants';

/**
 * Environment configuration separating Testing/Development from Production.
 * The dynamic Expo config provides APP_ENV when a public build variable is absent.
 */
export type AppEnvironment = 'development' | 'production';

const rawEnv =
  process.env.EXPO_PUBLIC_APP_ENV ??
  Constants.expoConfig?.extra?.APP_ENV ??
  process.env.NODE_ENV;

export const APP_ENV: AppEnvironment =
  rawEnv === 'production' || (!rawEnv && process.env.NODE_ENV === 'production')
    ? 'production'
    : 'development';

export const IS_PRODUCTION = APP_ENV === 'production';
export const IS_DEV_TESTING = !IS_PRODUCTION;
