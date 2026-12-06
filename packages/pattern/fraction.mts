/*
fraction.mts - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/fraction.mts>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import Fraction, { type FractionInput } from 'fraction.js';
import { TimeSpan } from './timespan.mts';
import { removeUndefineds } from './util.mjs';

declare module 'fraction.js' {
  export interface Fraction {
    sam(): Fraction;
    nextSam(): Fraction;
    wholeCycle(): TimeSpan;
    cyclePos(): Fraction;
    eq(other: FractionInput): boolean;
    ne(other: Fraction): boolean;
    max(other: Fraction): Fraction;
    maximum(...others: Fraction[]): Fraction;
    min(other: Fraction): Fraction;
    mulmaybe(other: FractionInput): Fraction;
    mulmaybe(other: undefined): undefined;
    mulmaybe(other: FractionInput | undefined): Fraction | undefined;
    divmaybe(other: FractionInput): Fraction;
    divmaybe(other: undefined): undefined;
    divmaybe(other: FractionInput | undefined): Fraction | undefined;
    submaybe(other: FractionInput): Fraction;
    submaybe(other: undefined): undefined;
    submaybe(other: FractionInput | undefined): Fraction | undefined;
    addmaybe(other: FractionInput): Fraction;
    addmaybe(other: undefined): undefined;
    addmaybe(other: FractionInput | undefined): Fraction | undefined;
    show(): `${number}/${number}`;
    or(other: FractionInput): Fraction;
  }
}

// Returns the start of the cycle.
Fraction.prototype.sam = function () {
  return this.floor();
};

// Returns the start of the next cycle.
Fraction.prototype.nextSam = function () {
  return this.sam().add(1);
};

// Returns a TimeSpan representing the begin and end of the Time value's cycle
Fraction.prototype.wholeCycle = function () {
  return new TimeSpan(this.sam(), this.nextSam());
};

// The position of a time value relative to the start of its cycle.
Fraction.prototype.cyclePos = function () {
  return this.sub(this.sam());
};

Fraction.prototype.lt = function (other) {
  return this.compare(other) < 0;
};

Fraction.prototype.gt = function (other) {
  return this.compare(other) > 0;
};

Fraction.prototype.lte = function (other) {
  return this.compare(other) <= 0;
};

Fraction.prototype.gte = function (other) {
  return this.compare(other) >= 0;
};

Fraction.prototype.eq = function (other) {
  return this.compare(other) == 0;
};

Fraction.prototype.ne = function (other) {
  return this.compare(other) != 0;
};

Fraction.prototype.max = function (other) {
  return this.gt(other) ? this : other;
};

Fraction.prototype.maximum = function (...others) {
  others = others.map((x) => new Fraction(x));
  return others.reduce((max, other) => other.max(max), this);
};

Fraction.prototype.min = function (other) {
  return this.lt(other) ? this : other;
};

Fraction.prototype.mulmaybe = function (this: Fraction, other) {
  return other !== undefined ? this.mul(other) : undefined;
} as Fraction['mulmaybe'];

Fraction.prototype.divmaybe = function (this: Fraction, other) {
  return other !== undefined ? this.div(other) : undefined;
} as Fraction['divmaybe'];

Fraction.prototype.addmaybe = function (this: Fraction, other) {
  return other !== undefined ? this.add(other) : undefined;
} as Fraction['addmaybe'];

Fraction.prototype.submaybe = function (this: Fraction, other) {
  return other !== undefined ? this.sub(other) : undefined;
} as Fraction['submaybe'];

Fraction.prototype.show = function (this: Fraction /* excludeWhole = false */) {
  // return this.toFraction(excludeWhole);
  return this.s * this.n + '/' + this.d;
} as Fraction['show'];

Fraction.prototype.or = function (other) {
  return this.eq(0) ? fraction(other) : this;
};

const fraction = (n: FractionInput) => {
  if (typeof n === 'number') {
    /*
    https://github.com/infusion/Fraction.js/#doubles
    „If you pass a double as it is, Fraction.js will perform a number analysis based on Farey Sequences."
    „If you want to keep the number as it is, convert it to a string, as the string parser will not perform any further observations“
    
    -> those farey sequences turn out to make pattern querying ~20 times slower! always use strings!
    -> still, some optimizations could be done: .mul .div .add .sub calls still use numbers
    */
    // n = String(n); // this is actually faster but imprecise...
  }
  return new Fraction(n);
};

export const gcd = (...fractions: Fraction[]) => {
  fractions = removeUndefineds(fractions);
  if (fractions.length === 0) {
    return undefined;
  }

  return fractions.reduce((gcd, fraction) => gcd.gcd(fraction), fraction(1));
};

export const lcm = (...fractions: (Fraction | undefined)[]) => {
  fractions = removeUndefineds<Fraction>(fractions);
  if (fractions.length === 0) {
    return undefined;
  }
  const x = fractions.pop();
  return fractions.reduce(
    (lcm, fraction) => (lcm === undefined || fraction === undefined ? undefined : lcm.lcm(fraction)),
    x,
  );
};

export const isFraction = (x: any): x is Fraction => x instanceof Fraction;

fraction._original = Fraction;

export type { Fraction, FractionInput };

export default fraction;

// "If you concern performance, cache Fraction.js objects and pass arrays/objects.“
// -> tested memoized version, but it's slower than unmemoized, even with repeated evaluation
/* const memo = {};
const memoizedFraction = (n) => {
  if (typeof n === 'number') {
    n = String(n);
  }
  if (memo[n] !== undefined) {
    return memo[n];
  }
  memo[n] = Fraction(n);
  return memo[n];
}; */
