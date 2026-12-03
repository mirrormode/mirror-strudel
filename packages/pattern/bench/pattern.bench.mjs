import { describe, bench } from 'vitest';

import { setCalculateSteps, sequence, stack } from '../index.mjs';

const pat64 = sequence(...Array(64).keys());

describe('steps', () => {
  setCalculateSteps(true);
  bench(
    '+tactus',
    () => {
      pat64.iter(64).fast(64).firstCycle();
    },
    { time: 1000 },
  );

  setCalculateSteps(false);
  bench(
    '-tactus',
    () => {
      pat64.iter(64).fast(64).firstCycle();
    },
    { time: 1000 },
  );
});

describe('stack', () => {
  setCalculateSteps(true);
  bench(
    '+tactus',
    () => {
      stack(pat64, pat64, pat64, pat64, pat64, pat64, pat64, pat64).fast(64).firstCycle();
    },
    { time: 1000 },
  );

  setCalculateSteps(false);
  bench(
    '-tactus',
    () => {
      stack(pat64, pat64, pat64, pat64, pat64, pat64, pat64, pat64).fast(64).firstCycle();
    },
    { time: 1000 },
  );
});
setCalculateSteps(true);
