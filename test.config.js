import { runNodeTests } from '@scottnath/devx/test-runner';

runNodeTests({
  testDir: ['src', 'scripts'],
  coverageExcludeGlobs: ['**/*.test.ts', '**/fixtures/**', '**/node_modules/**'],
});
