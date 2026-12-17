import eslint from '@eslint/js'
import prettier from 'eslint-plugin-prettier/recommended'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/lib/**',
      '**/nitrogen/**',
      '**/.expo/**',
      '**/android/**',
      '**/ios/**',
      // Agent worktrees: other checkouts of this repository.
      '.claude/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { globals: { ...globals.node } },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node, __DEV__: 'readonly' },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // The two classic rules, as @react-native/eslint-config had them. The
      // React Compiler rules of `recommended` are not turned on yet.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['package/jest.setup.js', '**/__tests__/**'],
    languageOptions: { globals: { ...globals.jest } },
    rules: {
      // Mocks of the native module and Expo's config objects.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    // Expo's Info.plist and entitlements objects are untyped.
    files: ['package/src/plugin/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    // Nitro reads a Hybrid View's props and methods from empty interfaces.
    files: ['**/*.nitro.ts'],
    rules: { '@typescript-eslint/no-empty-object-type': 'off' },
  },
  {
    // Loaded on first use, so the package imports without the native module.
    files: ['package/src/nitro.ts'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // Fonts and images are loaded with require() by design.
    files: ['example/**'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  // Formatting is part of the library's lint, as it was before the flat config.
  { ...prettier, files: ['package/**/*.{js,ts,tsx}'] }
)
