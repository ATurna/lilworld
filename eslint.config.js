import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  { files: ['**/*.js'], extends: [tseslint.configs.disableTypeChecked] },
  {
    // Architecture rules 1 and 3 (CLAUDE.md): sim is pure and deterministic.
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded src/sim/rng.ts.' },
        { object: 'Date', property: 'now', message: 'Sim time comes from state, not the clock.' },
        {
          object: 'performance',
          property: 'now',
          message: 'Sim time comes from state, not the clock.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date']",
          message: 'Sim time comes from state, not the clock.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['pixi.js', '*/render/*', '*/ui/*'],
              message: 'src/sim must not depend on render/UI.',
            },
          ],
        },
      ],
    },
  },
  prettier,
);
