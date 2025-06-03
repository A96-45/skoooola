module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      'react-native-reanimated/plugin',
      ["module-resolver", {
        alias: {
          "stream": "stream-browserify",
          crypto: "react-native-crypto",
          "@/lib/polyfills": "./lib/polyfills",
          "@": ".",
        },
        extensions: ['.js', '.jsx', '.ts', '.tsx']
      }],
    ],
  };
};
