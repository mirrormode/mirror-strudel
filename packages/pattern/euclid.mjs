/*
euclid.mjs - Bjorklund/Euclidean/Diaspora rhythms
Copyright (C) 2023 Rohan Drape and strudel contributors

See <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/euclid.mjs> for authors of this file.

The Bjorklund algorithm implementation is ported from the Haskell Music Theory Haskell module by Rohan Drape -
https://rohandrape.net/?t=hmt

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { silence } from './atoms.mjs';
import { makeJoinedPatternFunction, register } from './register.mjs';
import { timeCat } from './stepwise.mjs';
import { _morph } from './time-structure.mjs';
import { fastcat } from './composers.mjs';
import { rotate, splitAt, zipWith } from './util.mjs';
import Fraction from './fraction.mjs';

const left = function (n, x) {
  const [ons, offs] = n;
  const [xs, ys] = x;
  const [_xs, __xs] = splitAt(offs, xs);
  return [
    [offs, ons - offs],
    [zipWith((a, b) => a.concat(b), _xs, ys), __xs],
  ];
};

const right = function (n, x) {
  const [ons, offs] = n;
  const [xs, ys] = x;
  const [_ys, __ys] = splitAt(ons, ys);
  const result = [
    [ons, offs - ons],
    [zipWith((a, b) => a.concat(b), xs, _ys), __ys],
  ];
  return result;
};

const _bjorklund = function (n, x) {
  const [ons, offs] = n;
  return Math.min(ons, offs) <= 1 ? [n, x] : _bjorklund(...(ons > offs ? left(n, x) : right(n, x)));
};

export const bjorklund = function (ons, steps, rotation = 0) {
  const invert = ons < 0;
  const absOns = Math.abs(ons);
  const offs = steps - absOns;
  const ones = Array(absOns).fill([1]);
  const zeros = Array(offs).fill([0]);
  const result = _bjorklund([absOns, offs], [ones, zeros]);
  const pattern = result[1][0].flat().concat(result[1][1].flat());
  const inverted = invert ? pattern.map((x) => 1 - x) : pattern;
  if (rotation) {
    return rotate(inverted, -rotation);
  }
  return inverted;
};

/**
 * @example // A thirteenth-century Persian rhythm called Khafif-e-ramal.
 * note("c3").euclid(2,5)
 * @example // The archetypal pattern of the Cumbia from Colombia, as well as a Calypso rhythm from Trinidad.
 * note("c3").euclid(3,4)
 * @example // Another thirteenth century Persian rhythm by the name of Khafif-e-ramal, as well as a Rumanian folk-dance rhythm.
 * note("c3").euclidRot(3,5,2)
 * @example // A Ruchenitza rhythm used in a Bulgarian folk dance.
 * note("c3").euclid(3,7)
 * @example // The Cuban tresillo pattern.
 * note("c3").euclid(3,8)
 * @example // Another Ruchenitza Bulgarian folk-dance rhythm.
 * note("c3").euclid(4,7)
 * @example // The Aksak rhythm of Turkey.
 * note("c3").euclid(4,9)
 * @example // The metric pattern used by Frank Zappa in his piece titled Outside Now.
 * note("c3").euclid(4,11)
 * @example // Yields the York-Samai pattern, a popular Arab rhythm.
 * note("c3").euclid(5,6)
 * @example // The Nawakhat pattern, another popular Arab rhythm.
 * note("c3").euclid(5,7)
 * @example // The Cuban cinquillo pattern.
 * note("c3").euclid(5,8)
 * @example // A popular Arab rhythm called Agsag-Samai.
 * note("c3").euclid(5,9)
 * @example // The metric pattern used by Moussorgsky in Pictures at an Exhibition.
 * note("c3").euclid(5,11)
 * @example // The Venda clapping pattern of a South African children’s song.
 * note("c3").euclid(5,12)
 * @example // The Bossa-Nova rhythm necklace of Brazil.
 * note("c3").euclid(5,16)
 * @example // A typical rhythm played on the Bendir (frame drum).
 * note("c3").euclid(7,8)
 * @example // A common West African bell pattern.
 * note("c3").euclid(7,12)
 * @example // A Samba rhythm necklace from Brazil.
 * note("c3").euclidRot(7,16,14)
 * @example // A rhythm necklace used in the Central African Republic.
 * note("c3").euclid(9,16)
 * @example // A rhythm necklace of the Aka Pygmies of Central Africa.
 * note("c3").euclidRot(11,24,14)
 * @example // Another rhythm necklace of the Aka Pygmies of the upper Sangha.
 * note("c3").euclidRot(13,24,5)
 */

// Internal euclid function that uses pure values
const _euclid = function (pulses, steps, rotation, pat) {
  if (steps === 0 || pulses === 0) {
    return silence;
  }
  const cycles = Math.ceil(Math.abs(pulses) / Math.abs(steps));
  const totalSteps = cycles * steps;
  if (totalSteps < 0) {
    return _euclidLegato(pulses, -totalSteps, rotation, pat.fast(cycles)).slow(cycles);
  }
  return pat
    .fast(cycles)
    .struct(fastcat(...bjorklund(pulses, totalSteps, rotation)))
    .slow(cycles);
};

// Internal euclid legato function that uses pure values
const _euclidLegato = function (pulses, steps, rotation, pat) {
  let bin_pat = bjorklund(pulses, steps, 0);
  // Because the `gapless` algorithm logic assumes the first entry in bin_pat is a 1,
  // we rotate the pattern so the first onset is at the start.
  const firstOnset = bin_pat.indexOf(1);
  bin_pat = rotate(bin_pat, firstOnset);
  steps = Math.abs(steps);
  const gapless = bin_pat
    .join('')
    .split('1')
    .slice(1)
    .map((s) => [s.length + 1, true]);
  return pat.struct(timeCat(...gapless).late(Fraction(rotation + firstOnset).div(steps)));
};

// Internal euclid function that uses pattern values
const _joinedEuclid = makeJoinedPatternFunction(_euclid, (x) => x.innerJoin());

// Internal euclid function that properly applies the internal step count of the pattern where possible
const _euclidWithSteps = function (pulses, steps, rotation, pat, negateSteps = false) {
  // A negative step count swaps between normal and legato euclid.
  // To preserve the `steps.__pure` value we can't call `.mul(-1)` earlier,
  // so we use an additional boolean arg instead.
  const result = _joinedEuclid(pulses, negateSteps ? steps.mul(-1) : steps, rotation, pat);
  if (steps.__pure !== undefined) {
    result._steps = Math.abs(steps.__pure);
  }
  return result;
};

/**
 * Changes the structure of the pattern to form an Euclidean rhythm.
 * Euclidean rhythms are rhythms obtained using the greatest common
 * divisor of two numbers.  They were described in 2004 by Godfried
 * Toussaint, a Canadian computer scientist.  Euclidean rhythms are
 * really useful for computer/algorithmic music because they can
 * describe a large number of rhythms with a couple of numbers.
 *
 * A negative number of pulses inverts the pattern
 * so pulses happen in the gaps of the normal euclidean rhythm.
 *
 * A negative number of steps changes it into `euclidLegato`.
 *
 * @memberof Pattern.prototype
 * @name euclid
 * @tags temporal
 * @param {number} pulses the number of onsets/beats
 * @param {number} steps the number of steps to fill
 * @returns {Pattern}
 * @example
 * // The Cuban tresillo pattern.
 * note("c3").euclid(3,8)
 */
export const euclid = register(
  'euclid',
  (pulses, steps, pat, rotation = 0) => _euclidWithSteps(pulses, steps, rotation, pat),
  { patternify: false, optionalArgs: 1 },
);

/**
 * Like `euclidRot`, but the pulses, steps and rotation parameters are provided
 * using array notation in a single pattern.
 *
 * Steps and rotation are optional.
 * Rotation defaults to 0 and steps defaults to the value provided as pulses.
 *
 * @memberof Pattern.prototype
 * @name bjork
 * @tags temporal
 * @param {Array<number>} euc
 * @returns {Pattern}
 * @example
 * // A Samba rhythm necklace from Brazil
 * note("c3").bjork("3:16:14")
 */
export const bjork = register('bjork', function (euc, pat) {
  if (!Array.isArray(euc)) {
    euc = [euc];
  }
  const [pulses, steps = pulses, rot = 0] = euc;
  return _euclid(pulses, steps, rot, pat);
});

/**
 * Like `euclid`, but has an additional parameter for 'rotating' the resulting sequence.
 * @memberof Pattern.prototype
 * @name euclidRot
 * @synonyms euclidrot
 * @tags temporal
 * @param {number} pulses the number of onsets/beats
 * @param {number} steps the number of steps to fill
 * @param {number} rotation offset in steps
 * @returns {Pattern}
 * @example
 * // A Samba rhythm necklace from Brazil
 * note("c3").euclidRot(3,16,14)
 */
export const { euclidrot, euclidRot } = register(
  ['euclidrot', 'euclidRot'],
  (pulses, steps, rotation, pat) => _euclidWithSteps(pulses, steps, rotation, pat),
  { patternify: false },
);

/**
 * Similar to `euclid`, but each pulse is held until the next pulse,
 * so there will be no gaps.
 *
 * A negative number of steps changes it into `euclid`.
 * @name euclidLegato
 * @synonyms euclidlegato
 * @memberof Pattern.prototype
 * @tags temporal
 * @param {number} pulses the number of onsets/beats
 * @param {number} steps the number of steps to fill
 * @param {number} [rotation=0] offset in steps
 * @example
 * note("c3").euclidLegato(3,8)
 */
export const { euclidLegato, euclidlegato } = register(
  ['euclidLegato', 'euclidlegato'],
  (pulses, steps, pat, rotation = 0) => _euclidWithSteps(pulses, steps, rotation, pat, true),
  { patternify: false, optionalArgs: 1 },
);

/**
 * Similar to `euclid`, but each pulse is held until the next pulse,
 * so there will be no gaps, and has an additional parameter for 'rotating'
 * the resulting sequence.
 *
 * A negative number of steps changes it into `euclidRot`.
 * @name euclidLegatoRot
 * @synonyms euclidlegatorot
 * @memberof Pattern.prototype
 * @tags temporal
 * @param {number} pulses the number of onsets/beats
 * @param {number} steps the number of steps to fill
 * @param {number} rotation offset in steps
 * @example
 * note("c3").euclidLegatoRot(3,5,2)
 */
export const { euclidLegatoRot, euclidlegatorot } = register(
  ['euclidLegatoRot', 'euclidlegatorot'],
  (pulses, steps, rotation, pat) => _euclidWithSteps(pulses, steps, rotation, pat, true),
  { patternify: false },
);

/**
 * A 'euclid' variant with an additional parameter that morphs the resulting
 * rhythm from 0 (no morphing) to 1 (completely 'even'). For example
 * `sound("bd").euclidish(3,8,0)` would be the same as
 * `sound("bd").euclid(3,8)`, and `sound("bd").euclidish(3,8,1)` would be the
 * same as `sound("bd bd bd")`. `sound("bd").euclidish(3,8,0.5)` would have a
 * groove somewhere between.
 * Inspired by the work of Malcom Braff.
 * @name euclidish
 * @synonyms eish
 * @memberof Pattern.prototype
 * @tags temporal
 * @param {number} pulses the number of onsets
 * @param {number} steps the number of steps to fill
 * @param {number} groove exists between the extremes of 0 (straight euclidian) and 1 (straight pulse)
 * @example
 * sound("hh").euclidish(7,12,sine.slow(8))
 * .pan(sine.slow(8))
 */
export const { euclidish, eish } = register(
  ['euclidish', 'eish'],
  function (pulses, steps, perc, pat) {
    const result = _euclidishJoined(pulses, steps, perc, pat);
    if (steps.__pure !== undefined) {
      result._steps = Math.abs(steps.__pure);
    }
    return result;
  },
  { patternify: false },
);
const _euclidishJoined = makeJoinedPatternFunction(
  function (pulses, steps, perc, pat) {
    const morphed = _morph(bjorklund(pulses, steps), new Array(pulses).fill(1), perc);
    return pat.struct(morphed).setSteps(steps);
  },
  (x) => x.innerJoin(),
);
