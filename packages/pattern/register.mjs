/*
register.mjs - Register is used to dynamically define new extension methods onto the pattern prototype
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/register.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { isPattern, Pattern } from './pattern.mjs';
import { reify } from './atoms.mjs';
import { curry, throwUnknownArgs } from './util.mjs';

export const strudelScope = {};

// The register function takes a config object with named parameters as an argument.
// For backwards compatibility with the old function signature, it also supports
// specifying those old arguments as actual separate arguments.
// The old signature looks like this:
//
//   `register(name, func, patternify, preserveSteps, join)`
//
// Because patternify is a boolean and the config is an object
// we can easily disambiguate between the old and the new calling signature.
//
function parseConfigArguments(config, ...args) {
  if (typeof config === 'object') {
    return config;
  } else {
    return {
      patternify: config,
      preserveSteps: args[0],
      join: args[1],
    };
  }
}

/**
 * Registers a new pattern method. The method is added to the Pattern class + the standalone function is returned from register.
 *
 * @tags functional
 * @param {string | string[]} name name of the function, or an array of names to be used as synonyms
 * @param {Function} func function with 1 or more params, where the last is the current pattern
 * @param {object} config an object with more options
 * @param {boolean} [config.patternify=true] defaults to true; if set to false, you will have more control over the arguments to `func` as they will be
 *   in their raw pattern form and it will be up to you query them for values
 * @param {boolean} [config.preserveSteps=false] copy the internal step count from the source pattern to the result
 * @param {function(Pattern):Pattern} [config.join=(x) => x.innerJoin()] the join method used to flatten the pattern returned by `func`
 * @param {*} configArgs used for backwards compatible calling signature: register(name, func, patternify, preserveSteps, join)
 * @returns {object}
 * @example
 * const vlpf = register('vlpf', (freq, pat) => {
 *   return pat.fmap((v) => ({...v, cutoff: freq * (v.velocity ?? 1) }));
 * })
 * s("saw").seg(8).velocity(rand).vlpf(800)
 *
 */
export function register(name, func, config = {}, ...configArgs) {
  checkNameIsNotPattern(name);

  const {
    patternify = true,
    preserveSteps = false,
    join = (x) => x.innerJoin(),
    ...rest
  } = parseConfigArguments(config, ...configArgs);

  throwUnknownArgs(`register('${name}')`, rest);

  const arity = func.length;

  const pfunc = patternify
    ? makeJoinedPatternFunction(func, preserveSteps, join)
    : makeUnjoinedPatternFunction(func, preserveSteps);

  // If there are patternified args, make a raw version.
  const rawFunc = arity > 1 ? makeRawPatternFunction(func, preserveSteps) : undefined;

  // toplevel functions get curried as well as patternified
  // because pfunc uses spread args, we need to state the arity explicitly!
  const curried = curryPattern(pfunc, arity);

  if (Array.isArray(name)) {
    const result = {};
    for (const alias of name) {
      checkNameIsNotPattern(alias);
      assignToPrototype(alias, rawFunc, pfunc, curried, arity, preserveSteps);
      result[alias] = curried;
    }
    return result;
  } else {
    assignToPrototype(name, rawFunc, pfunc, curried, arity, preserveSteps);
    return curried;
  }
}

function checkNameIsNotPattern(name) {
  if (isPattern(name)) {
    throw new Error(
      'Name argument for register is a pattern, try using single quotes (\'name\') instead of double quotes ("name")',
    );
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
    return func(...mergePatternWithArgs(this, args));
  };
}

// Currently the pattern is passed in as the last argument to the registered callback.
// This function is used to pluck that argument from the argument list in the relevant spots.
// We may want to reorder the arguments in the future to put the pattern at the front
// so we can support optional arguments.
// This function serves as a singular spot to do that.
function splitPatternFromArgs(args) {
  return [args[args.length - 1], args.slice(0, -1)];
}

// Similarly, this function is used to combine pat with the arguments again.
// It is the reverse of splitPatternFromArgs
function mergePatternWithArgs(pat, args) {
  return [...args, pat];
}

// A curried version of a registered function takes the pattern as its final argument.
// This function reorders those arguments so pat is in the right location.
function curryPattern(func, arity) {
  const wrapped = function (...args) {
    const pat = args[args.length - 1];
    const firstArgs = args.slice(0, -1);
    return func(...mergePatternWithArgs(pat, firstArgs));
  };
  return curry(wrapped, arity);
}

// Creates the raw version of the registered function.
// The arguments are not reified, and the function is not joined.
function makeRawPatternFunction(func, preserveSteps) {
  return function (...rawArgs) {
    const [pat, args] = splitPatternFromArgs(rawArgs);
    const result = func(...mergePatternWithArgs(pat, args));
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
  return function (...rawArgs) {
    const [pat, args] = splitPatternFromArgs(rawArgs.map(reify));
    const result = func(...mergePatternWithArgs(pat, args));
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

  return function (...rawArgs) {
    const [pat, args] = splitPatternFromArgs(rawArgs.map(reify));
    let result;

    if (arity === 1) {
      result = func(pat);
    } else if (args.every((arg) => arg.__pure != undefined)) {
      const pureArgs = args.map((arg) => arg.__pure);
      const pureLocs = args.filter((arg) => arg.__pure_loc).map((arg) => arg.__pure_loc);
      result = func(...mergePatternWithArgs(pat, pureArgs));
      result = result.withContext((context) => {
        const locations = (context.locations || []).concat(pureLocs);
        return { ...context, locations };
      });
    } else {
      const [left, ...right] = args;

      let mapFn = (...mapFnArgs) => {
        return func(...mergePatternWithArgs(pat, mapFnArgs));
      };
      mapFn = curry(mapFn, arity - 1);
      result = join(right.reduce((acc, p) => acc.appLeft(p), left.fmap(mapFn)));
    }
    if (preserveSteps) {
      result._steps = pat._steps;
    }
    return result;
  };
}
