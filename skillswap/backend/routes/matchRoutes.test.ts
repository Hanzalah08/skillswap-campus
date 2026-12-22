import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

mock.module(new URL('../config/db.ts', import.meta.url), {
  namedExports: {
    User: {},
    Skill: {},
    ExchangeRequest: {},
    Review: {},
  },
});
mock.module(new URL('../middleware/auth.ts', import.meta.url), {
  namedExports: { requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() },
});

const { computeBalancedMatchScore } = await import('./matchRoutes.ts');

const cases: Array<{
  input: [number, number, number, number, boolean];
  expected?: { score: number; isPerfectSwap: boolean };
}> = [
  { input: [0, 0, 0, 0, true], expected: { score: 28, isPerfectSwap: false } },
  { input: [0, 0, 0, 0, false], expected: { score: 15, isPerfectSwap: false } },
  { input: [1, 1, 0, 3, false], expected: { score: 53, isPerfectSwap: false } },
  { input: [1, 4, 0, 3, false], expected: { score: 38, isPerfectSwap: false } },
  { input: [10, 10, 0, 5, false], expected: { score: 65, isPerfectSwap: false } },
  { input: [2, 4, 2, 4, false], expected: { score: 82, isPerfectSwap: true } },
  { input: [1, 10, 1, 10, false], expected: { score: 64, isPerfectSwap: true } },
  { input: [4, 4, 4, 4, false], expected: { score: 99, isPerfectSwap: true } },
  { input: [2, 0, 0, 0, false], expected: { score: 36, isPerfectSwap: false } },
  { input: [Number.NaN, 4, 2, 4, false], expected: { score: 46, isPerfectSwap: false } },
];

test('computes balanced match scores and handles invalid totals and counts', () => {
  for (const { input, expected } of cases) {
    const result = computeBalancedMatchScore(...input);
    if (expected) assert.deepEqual(result, expected);
    assert.ok(Number.isFinite(result.score));
    assert.ok(result.score >= 15 && result.score <= 99);
  }
});
