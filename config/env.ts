/**
 * Environment configuration separating Testing/Development from Production.
 * Set EXPO_PUBLIC_APP_ENV=production in your production build (.env / EAS profile)
 * to hide all developer reset tools and demo code hints.
 */
export type AppEnvironment = 'development' | 'production';

const rawEnv = process.env.EXPO_PUBLIC_APP_ENV;

export const APP_ENV: AppEnvironment =
  rawEnv === 'production' || (!rawEnv && process.env.NODE_ENV === 'production')
    ? 'production'
    : 'development';

export const IS_PRODUCTION = APP_ENV === 'production';
export const IS_DEV_TESTING = !IS_PRODUCTION;
