import next from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';

const config = [
  { ignores: ['mock/', '.next/', 'coverage/', 'reports/', '.stryker-tmp/', 'next-env.d.ts'] },
  ...next,
  ...typescript,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': 'error',
      eqeqeq: 'error',
    },
  },
  {
    // Screens get data only through the permission layer [P1].
    files: ['src/app/**', 'src/components/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/server/db', '**/server/db/**', 'pg', 'drizzle-orm', 'drizzle-orm/**'],
              message:
                'Screens must not read the database directly. Use a function from src/server that checks access.',
            },
          ],
        },
      ],
    },
  },
];

export default config;
