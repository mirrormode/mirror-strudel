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

  let pfunc = patternify ? makeJoinedPatternFunction(func, join) : makeUnjoinedPatternFunction(func);

  // Make a raw version
  let rawFunc = arity > 1 ? func : undefined;

  if (preserveSteps) {
    pfunc = preservePatternSteps(pfunc);
    if (rawFunc !== undefined) {
      rawFunc = preservePatternSteps(rawFunc);
    }
  }

  // toplevel functions get curried as well as patternified
  // because pfunc uses spread args, we need to state the arity explicitly!
  const curried = curryPattern(pfunc, arity);

  if (Array.isArray(name)) {
    const result = {};
    for (const alias of name) {
      checkNameIsNotPattern(alias);
      assignToPrototype(alias, rawFunc, pfunc, curried, arity);
      result[alias] = curried;
    }
    return result;
  } else {
    assignToPrototype(name, rawFunc, pfunc, curried, arity);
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

// Preserves the internal step count from the source pattern to the result
function preservePatternSteps(func) {
  return function (...args) {
    const pat = getPatternFromArgs(args);
    const result = func(...args);
    result._steps = pat._steps;
    return result;
  };
}

// Get the pattern from the arguments.
function getPatternFromArgs(args) {
  return args[args.length - 1];
}
// Splits the pattern argument from the rest of the arguments.
// It is the inverse of mergePatternWithArgs
function splitPatternFromArgs(args) {
  return [args[args.length - 1], args.slice(0, -1)];
}

// Merge the pattern argument with the rest of the arguments.
// It is the inverse of splitPatternFromArgs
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

// Creates an unjoined version of the registered function.
// The arguments are reified, but the registered callback has the
// responsibility of joining those patterns.
function makeUnjoinedPatternFunction(func) {
  return function (...rawArgs) {
    return func(...rawArgs.map(reify));
  };
}

/**
 * Creates a joined version of the registered function.
 * The arguments are reified and then joined before their values
 * are passed on to the registered callback.
 *
 * @param {Function} func a callback with a set number of arguments, where the last argument is the pattern to apply it to
 * @param {Function} join the function used to join the results returned by `func`
 * @returns {Pattern}
 */
export function makeJoinedPatternFunction(func, join) {
  const arity = func.length;

  return function (...rawArgs) {
    const [pat, args] = splitPatternFromArgs(rawArgs.map(reify));
    let result;

    if (arity === 1) {
      // There is only one argument, so nothing needs to be done.
      result = func(pat);
    } else if (args.every((arg) => arg.__pure != undefined)) {
      // All arguments have a pure value, so the function is called with those values directly.
      const pureArgs = args.map((arg) => arg.__pure);
      const pureLocs = args.filter((arg) => arg.__pure_loc).map((arg) => arg.__pure_loc);
      result = func(...mergePatternWithArgs(pat, pureArgs));
      result = result.withContext((context) => {
        const locations = (context.locations || []).concat(pureLocs);
        return { ...context, locations };
      });
    } else {
      // At least one argument is a non-pure pattern, so the arguments must be joined.
      const [left, ...right] = args;

      let mapFn = (...mapFnArgs) => {
        return func(...mergePatternWithArgs(pat, mapFnArgs));
      };
      mapFn = curry(mapFn, arity - 1);
      result = join(right.reduce((acc, p) => acc.appLeft(p), left.fmap(mapFn)));
    }
    return result;
  };
}
