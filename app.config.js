const appJson = require('./app.json');

const environment = process.env.SKOOLA_ENV ?? 'production';
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ?? appJson.expo.android.googleServicesFile;

if (environment !== 'development' && environment !== 'production') {
  throw new Error('SKOOLA_ENV must be either development or production.');
}

const isProduction = environment === 'production';
const supabaseUrl = isProduction
  ? process.env.SUPABASE_PRODUCTION_URL ?? appJson.expo.extra.SUPABASE_URL
  : process.env.SUPABASE_DEVELOPMENT_URL ?? 'https://eqoezxwdafyctumzunqc.supabase.co';
const supabaseAnonKey = isProduction
  ? process.env.SUPABASE_PRODUCTION_ANON_KEY ?? appJson.expo.extra.SUPABASE_ANON_KEY
  : process.env.SUPABASE_DEVELOPMENT_ANON_KEY ??
    'sb_publishable_ZBl1Hn_us_tApijCuOlmYA_9yMJ6ESB';

const expectedProjectRef = isProduction ? 'ezvkntmwibfenkadtrmx' : 'eqoezxwdafyctumzunqc';
if (new URL(supabaseUrl).hostname !== `${expectedProjectRef}.supabase.co`) {
  throw new Error(`The ${environment} app configuration points to an unexpected Supabase project.`);
}

module.exports = {
  ...appJson.expo,
  android: {
    ...appJson.expo.android,
    googleServicesFile,
  },
  plugins: [...(appJson.expo.plugins || []), 'expo-background-task'],
  extra: {
    ...appJson.expo.extra,
    APP_ENV: environment,
    SUPABASE_URL: supabaseUrl,
    SUPABASE_ANON_KEY: supabaseAnonKey,
  },
};
