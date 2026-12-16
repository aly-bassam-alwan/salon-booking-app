// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended');

module.exports = defineConfig([
  expoConfig,
  eslintPluginPrettierRecommended,
  {
    ignores: [
      'dist/*',
      'build/*',
      'coverage/*',
      '.expo/*',
      'expo-env.d.ts',
      'src/types/database.ts',
      // Deno code (Edge Functions): checked with `deno check`, not the app's toolchain.
      'supabase/functions/*',
    ],
  },
]);
