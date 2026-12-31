import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'mobile/android/**',
      'mobile/.expo/**',
      '**/coverage/**',
      '.tools/**',
      'database/**',
      '.npm-cache/**',
      // Scratch space for Vite/esbuild and the headless UI smoke test (browser
      // profile, screenshots) — never application source.
      '.tmp/**',
    ],
  },
  ...tseslint.configs.recommended,
  { files: ['mobile/*.config.js', 'mobile/plugins/*.js'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      'no-console': ['warn', { allow: ['error', 'warn'] }],
      eqeqeq: ['error', 'smart'],
      'prefer-const': 'error',
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx', '**/tests/**/*.ts'],
    rules: {
      'no-console': 'off',
    },
  }
);
