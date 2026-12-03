/*
pattern-multi.mjs - Assignment of multi-pattern functions to the pattern prototype
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/pattern-multi.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { Pattern } from './pattern.mjs';
import { slowcat, fastcat, cat, sequence, seq, stack } from './pattern-combiners.mjs';
import { stackLeft, stackRight, stackCenter, stackCentre, stackRepeat } from './pattern-stepwise.mjs';

// These are all top-level functions that combine an arbitrary number of patterns.
// Here we construct the Pattern member versions so they can be chained with other functions.

const multiPatternFunctions = {
  stack,
  stackLeft,
  stackRight,
  stackCenter,
  stackCentre,
  stackRepeat,
  sequence,
  seq,
  cat,
  fastcat,
  slowcat,
};

for (const [name, func] of Object.entries(multiPatternFunctions)) {
  Pattern.prototype[name] = function (...pats) {
    return func(this, ...pats);
  };
}
