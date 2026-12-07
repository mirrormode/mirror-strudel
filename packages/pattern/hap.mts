/*
hap.mts - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/hap.mts>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/
import fraction, { type Fraction, type FractionInput } from './fraction.mts';
import { stringifyValues } from './util.mjs';
import TimeSpan from './timespan.mts';

export interface Location {
  start: number;
  end: number;
}

export type OnSchedule<R = void> = (hap: Hap, t: number, cps: number) => R;

export interface HapContext {
  tags?: string[] | undefined;
  locations?: Location[] | undefined;
  type?: 'midi' | 'frequency' | 'note' | undefined;
  onSchedule?: OnSchedule | undefined;
  dominantSchedule?: boolean | undefined;
}

type StateFunction = (...args: any[]) => any;

type IsStateful<T> = T extends StateFunction ? true | false : false;

function hasProperty<K extends PropertyKey, V>(
  value: unknown,
  key: K,
  checkType: (value: unknown) => value is V,
): value is Record<K, V> {
  return typeof value === 'object' && value !== null && key in value && checkType((value as any)[key]);
}

const hasDuration = (value: unknown) => hasProperty(value, 'duration', (v) => typeof v === 'number');
const hasClip = (value: unknown) => hasProperty(value, 'clip', (v) => typeof v === 'number');

export function isStatefulHap<T>(hap: Hap<T>): hap is Hap<T> & { value: StateFunction; stateful: true } {
  return hap.stateful;
}

/**
 * @tags internals
 * @class Event class, representing a discrete or samples event (or "happening").
 * This might be a fragment of an event, in which case the
 * timespan will be smaller than the 'whole' timespan, otherwise the
 * two timespans will be the same.
 *
 * The word "Event" is more or less a reserved word in javascript, hence this
 * class is named called `Hap`.
 */
export class Hap<Value = any> {
  whole: TimeSpan | undefined;
  part: TimeSpan;
  value: Value;
  context: HapContext;
  stateful: IsStateful<Value>;

  /**
   * Create a hap. Create a hap. Haps and patterns are considered immutable, but you can create a new pattern with modified haps with functions like {@link Pattern#withHaps} and {@link Pattern#withValue}.
   *
   * @param {TimeSpan | undefined} whole timespan. If the event represents a continuously changing value
   * then the whole will be returned as None, in which case the given value will have been sampled from
   * the the start of the `part` timespan.
   * @param {TimeSpan} part of the timespan. May never extend outside of the `whole`.
   * @param {function(State):* | *} value active during the timespan `part`. Must be a function if `stateful` is set to `true`.
   * @param {object} [context={}] - The context is to store metadata. When two patterns are combined, their context objects are merged.
   * @param {Array<{ start: number, end: number }>} [context.locations] - list of source code locations causing the event
   * @param {string[]} [context.tags] Metadata about the Hap
   * @param {boolean} [stateful=false] - (experimental) if true the value depends on the state.
   *
   * @example
   * // Keep only haps whose full `whole` timespan is at least half a cycle long
   * s("bd, sd*2, hh*4")
   * .filterHaps((hap) => hap.whole !== undefined && hap.whole.duration >= 0.5);
   *
   * @example
   * // Keep only haps that begin within the first half of a cycle
   * note("c3 d3 e3 f3")
   * .filterHaps((hap) => hap.part.begin < 0.5);
   *
   */
  constructor(
    whole: TimeSpan | undefined,
    part: TimeSpan,
    value: Value,
    context: HapContext = {},
    stateful: boolean = false,
  ) {
    this.whole = whole;
    this.part = part;
    this.value = value;
    this.context = context;
    this.stateful = stateful as IsStateful<Value>;
    if (stateful) {
      console.assert(typeof this.value === 'function', 'Stateful values must be functions');
    }
  }

  get duration() {
    let duration: Fraction | undefined;
    if (hasDuration(this.value)) {
      duration = fraction(this.value.duration);
    } else {
      duration = this.whole?.duration;
    }
    if (hasClip(this.value)) {
      return duration?.mul(this.value.clip);
    }
    return duration;
  }

  get endClipped() {
    if (this.duration === undefined) {
      return this.whole?.end;
    }
    return this.whole?.begin.add(this.duration);
  }

  isActive(currentTime: FractionInput) {
    return (this.whole?.begin.lte(currentTime) && this.endClipped?.gte(currentTime)) ?? false;
  }

  isInPast(currentTime: FractionInput) {
    return this.endClipped?.lt(currentTime) ?? false;
  }
  isInNearPast(margin: FractionInput, currentTime: FractionInput) {
    return this.endClipped?.add(margin).gte(currentTime) ?? false;
  }

  isInFuture(currentTime: FractionInput) {
    return this.whole?.begin.gt(currentTime) ?? false;
  }
  isInNearFuture(margin: FractionInput, currentTime: FractionInput) {
    return (this.whole?.begin.gt(currentTime) && this.whole.begin.sub(margin).lt(currentTime)) ?? false;
  }
  isWithinTime(min: FractionInput, max: FractionInput) {
    return (this.whole?.begin.lte(max) && this.endClipped?.gte(min)) ?? false;
  }

  wholeOrPart() {
    return this.whole ? this.whole : this.part;
  }

  withSpan(func: (span: TimeSpan) => TimeSpan) {
    // Returns a new hap with the function f applies to the hap timespan.
    const whole = this.whole ? func(this.whole) : undefined;
    return new Hap(whole, func(this.part), this.value, this.context);
  }

  withValue<T>(func: (value: Value) => T) {
    // Returns a new hap with the function f applies to the hap value.
    return new Hap(this.whole, this.part, func(this.value), this.context);
  }

  hasOnset() {
    // Test whether the hap contains the onset, i.e that
    // the beginning of the part is the same as that of the whole timespan.
    return this.whole !== undefined && this.whole.begin.equals(this.part.begin);
  }

  hasTag(tag: string) {
    return this.context.tags?.includes(tag);
  }

  // TODO: Add typing to hap state
  resolveState(state: any): [any, Hap] {
    if (isStatefulHap(this) && this.hasOnset()) {
      console.log('stateful');
      const func = this.value;
      const [newState, newValue] = func(state);
      return [newState, new Hap(this.whole, this.part, newValue, this.context, false)];
    }
    return [state, this];
  }

  spanEquals(other: Hap) {
    return (
      ((this.whole === undefined && other.whole === undefined) ||
        (other.whole !== undefined && this.whole?.equals(other.whole))) ??
      false
    );
  }

  equals(other: Hap): other is Hap<Value> {
    return (
      this.spanEquals(other) &&
      this.part.equals(other.part) &&
      // TODO would == be better ??
      this.value === other.value
    );
  }

  show(compact = false) {
    const value =
      typeof this.value === 'object'
        ? compact
          ? JSON.stringify(this.value).slice(1, -1).replaceAll('"', '').replaceAll(',', ' ')
          : JSON.stringify(this.value)
        : this.value;
    let spans = '';
    if (this.whole == undefined) {
      spans = '~' + this.part.show;
    } else {
      let is_whole = this.whole.begin.equals(this.part.begin) && this.whole.end.equals(this.part.end);
      if (!this.whole.begin.equals(this.part.begin)) {
        spans = this.whole.begin.show() + ' ⇜ ';
      }
      if (!is_whole) {
        spans += '(';
      }
      spans += this.part.show();
      if (!is_whole) {
        spans += ')';
      }
      if (!this.whole.end.equals(this.part.end)) {
        spans += ' ⇝ ' + this.whole.end.show();
      }
    }
    return '[ ' + spans + ' | ' + value + ' ]';
  }

  showWhole(compact = false) {
    return `${this.whole == undefined ? '~' : this.whole.show()}: ${stringifyValues(this.value, compact)}`;
  }

  combineContext(b: Hap): HapContext {
    const a = this;
    return { ...a.context, ...b.context, locations: (a.context.locations || []).concat(b.context.locations || []) };
  }

  setContext(context: HapContext) {
    return new Hap(this.whole, this.part, this.value, context);
  }

  withContext(f: (context: HapContext) => HapContext) {
    return new Hap(this.whole, this.part, this.value, f(this.context));
  }

  ensureObjectValue() {
    /* if (isNote(hap.value)) {
      // supports primitive hap values that look like notes
      hap.value = { note: hap.value };
    } */
    if (typeof this.value !== 'object') {
      throw new Error(
        `expected hap.value to be an object, but got "${this.value}". Hint: append .note() or .s() to the end`,
      );
    }
  }
}

export default Hap;
