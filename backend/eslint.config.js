import tseslint from 'typescript-eslint';

// Backend lint config. This workspace previously had no config of its own, so
// `eslint .` here silently inherited the frontend (React) config from the
// repository root and linted generated code.
export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'coverage/**',
      // Generated code — never lint or reformat:
    ],
  },
  {
    extends: [...tseslint.configs.recommended],
    files: ['**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    rules: {
      // Matches the frontend config's existing convention; unused symbols are
      // still caught by `tsc` (noUnusedLocals/noUnusedParameters) in typecheck.
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
);
