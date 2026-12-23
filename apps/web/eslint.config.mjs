import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import eslintConfigPrettier from 'eslint-config-prettier';
import { sharedRules } from '../../eslint.config.mjs';

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: sharedRules,
  },
  eslintConfigPrettier,
];

export default eslintConfig;
