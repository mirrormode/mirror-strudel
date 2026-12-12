/*
register.mjs - Register is used to dynamically define new extension methods onto the pattern prototype
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/register.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { isPattern, Pattern } from './pattern.mjs';
import { reify } from './atoms.mjs';
import { curry } from './util.mjs';

export const strudelScope = {};

/**
 * Registers a new pattern method. The method is added to the Pattern class + the standalone function is returned from register.
 *
 * @tags functional
 * @param {string | string[]} name name of the function, or an array of names to be used as synonyms
 * @param {Function} func function with 1 or more params, where last is the current pattern
 * @param {boolean} [patternify=false] defaults to true; if set to false, you will have more control over the arguments to `func` as they will be
 *   in their raw form and it will be up to you to patternify them and/or query them for values
 * @param {boolean} [preserveSteps=false]
 * @param {function(Pattern):Pattern} [join=(x) => x.innerJoin()]
 * @returns {object}
 * @example
 * const vlpf = register('vlpf', (freq, pat) => {
 *   return pat.fmap((v) => ({...v, cutoff: freq * (v.velocity ?? 1) }));
 * })
 * s("saw").seg(8).velocity(rand).vlpf(800)
 *
 */
export function register(name, func, patternify = true, preserveSteps = false, join = (x) => x.innerJoin()) {
  if (isPattern(name)) {
    throw new Error(
      'Name argument for register is a pattern, try using single quotes (\'name\') instead of double quotes ("name")',
    );
  }

  const arity = func.length;

  const pfunc = patternify
    ? makeJoinedPatternFunction(func, preserveSteps, join)
    : makeUnjoinedPatternFunction(func, preserveSteps);

  // If there are patternified args, make a raw version.
  const rawFunc = arity > 1 ? makeRawPatternFunction(func, preserveSteps) : undefined;

  // toplevel functions get curried as well as patternified
  // because pfunc uses spread args, we need to state the arity explicitly!
  const curried = curry(pfunc, arity);

  if (Array.isArray(name)) {
    const result = {};
    for (const alias of name) {
      assignToPrototype(alias, rawFunc, pfunc, curried, arity, preserveSteps);
      result[alias] = curried;
    }
    return result;
  } else {
    assignToPrototype(name, rawFunc, pfunc, curried, arity, preserveSteps);
    return curried;
  }
}

// Assigns the different versions of the registered function to the prototype and strudelscope
function assignToPrototype(name, rawFunc, pfunc, curried, arity) {
  Pattern.prototype[name] = enforceArity(name, pfunc, arity);
  strudelScope[name] = curried;

  if (rawFunc !== undefined) {
    Pattern.prototype['_' + name] = enforceArity(name, rawFunc, arity);
  }
}

// Wraps a function to make sure an error is thrown when it is called with the wrong number of arguments
function enforceArity(name, func, arity) {
  arity--; // the pattern argument is not provided by the user, so the actual arity is one less
  return function (...args) {
    if (arity !== args.length) {
      throw new Error(`.${name}() expects ${arity} inputs but got ${args.length}.`);
    }
    return func(...args, this);
  };
}

// Currently the pattern is passed in as the last argument to the registered callback.
// This function is used to pluck that argument from the argument list in the relevant spots.
// We may want to reorder the arguments in the future to put the pattern at the front
// so we can support optional arguments.
// This function serves as a singular spot to do that. Though currying does need to be updated as well.
function getPatternFromArgs(args) {
  return args[args.length - 1];
}

// Creates the raw version of the registered function.
// The arguments are not reified, and the function is not joined.
function makeRawPatternFunction(func, preserveSteps) {
  return function (...args) {
    const pat = getPatternFromArgs(args);
    const result = func(...args);
    if (preserveSteps) {
      result.setSteps(pat._steps);
    }
    return result;
  };
}

// Creates an unjoined version of the registered function.
// The arguments are reified, but the registered callback has the
// responsibility of joining those patterns.
function makeUnjoinedPatternFunction(func, preserveSteps) {
  return function (...args) {
    args = args.map(reify);
    const pat = getPatternFromArgs(args);
    const result = func(...args);
    if (preserveSteps) {
      result._steps = pat._steps;
    }
    return result;
  };
}

// Creates a joined version of the registered function.
// The arguments are reified and then joined before their values
// are passed on to the registered callback.
function makeJoinedPatternFunction(func, preserveSteps, join) {
  const arity = func.length;

  return function (...args) {
    args = args.map(reify);
    const pat = getPatternFromArgs(args);
    let result;

    if (arity === 1) {
      result = func(pat);
    } else {
      const firstArgs = args.slice(0, -1);

      if (firstArgs.every((arg) => arg.__pure != undefined)) {
        const pureArgs = firstArgs.map((arg) => arg.__pure);
        const pureLocs = firstArgs.filter((arg) => arg.__pure_loc).map((arg) => arg.__pure_loc);
        result = func(...pureArgs, pat);
        result = result.withContext((context) => {
          const locations = (context.locations || []).concat(pureLocs);
          return { ...context, locations };
        });
      } else {
        const [left, ...right] = firstArgs;

        let mapFn = (...args) => {
          return func(...args, pat);
        };
        mapFn = curry(mapFn, arity - 1);
        result = join(right.reduce((acc, p) => acc.appLeft(p), left.fmap(mapFn)));
      }
    }
    if (preserveSteps) {
      result._steps = pat._steps;
    }
    return result;
  };
}
