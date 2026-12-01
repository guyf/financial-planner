import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', '.wrangler', 'worker-configuration.d.ts'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['scripts/**'], languageOptions: { globals: { process: 'readonly', console: 'readonly' } } },
  {
    // core is pure domain logic: no UI, HTTP or database code.
    files: ['src/core/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['**/worker/**', '**/web/**', '**/db/**', 'react', 'hono'] }],
    },
  },
)
