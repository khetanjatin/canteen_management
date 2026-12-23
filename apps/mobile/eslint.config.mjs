import expoConfig from 'eslint-config-expo/flat.js';
import eslintConfigPrettier from 'eslint-config-prettier';
import { sharedRules } from '../../eslint.config.mjs';

export default [
  {
    ignores: ['.expo/**', 'dist/**', 'babel.config.js', 'metro.config.js', 'plugins/**'],
  },
  ...expoConfig,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: sharedRules,
  },
  eslintConfigPrettier,
];
