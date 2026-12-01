import 'react-native-get-random-values';
import 'react-native-url-polyfill/auto';
import { Buffer } from 'buffer';
import * as Crypto from 'expo-crypto';

// Polyfill Buffer globally
if (typeof global.Buffer === 'undefined') {
  global.Buffer = Buffer;
}

// Ensure Web Crypto API has randomUUID
if (typeof global.crypto === 'undefined') {
  (global as any).crypto = {};
}

if (!global.crypto.randomUUID) {
  global.crypto.randomUUID = Crypto.randomUUID;
}
