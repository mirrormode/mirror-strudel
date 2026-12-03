import { describe, bench } from 'vitest';

import { setCalculateSteps, rand, useRNG } from '../index.mjs';

const testingResolution = 128;

const _generateRandomPattern = () => rand.iter(testingResolution).fast(testingResolution).firstCycle();

describe('old random', () => {
  setCalculateSteps(true);
  bench(
    '+tactus',
    () => {
      useRNG('legacy');
      _generateRandomPattern();
    },
    {
      time: 1000,
      teardown() {
        useRNG('legacy');
      },
    },
  );

  setCalculateSteps(false);
  bench(
    '-tactus',
    () => {
      useRNG('precise');
      _generateRandomPattern();
    },
    {
      time: 1000,
      teardown() {
        useRNG('legacy');
      },
    },
  );
});

describe('random', () => {
  setCalculateSteps(true);
  bench('+tactus', _generateRandomPattern, { time: 1000 });

  setCalculateSteps(false);
  bench('-tactus', _generateRandomPattern, { time: 1000 });
});

setCalculateSteps(true);
