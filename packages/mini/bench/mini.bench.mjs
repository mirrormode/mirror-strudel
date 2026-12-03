import { describe, bench } from 'vitest';

import { setCalculateSteps } from '@strudel/pattern';
import { mini } from '../index.mjs';

describe('mini', () => {
  setCalculateSteps(true);
  bench(
    '+tactus',
    () => {
      mini('a b c*3 [c d e, f g] <a b [c d?]>').fast(64).firstCycle();
    },
    { time: 1000 },
  );

  setCalculateSteps(false);
  bench(
    '-tactus',
    () => {
      mini('a b c*3 [c d e, f g] <a b [c d?]>').fast(64).firstCycle();
    },
    { time: 1000 },
  );
  setCalculateSteps(true);
});
