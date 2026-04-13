/*
webaudio.mjs - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/webaudio.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import * as strudel from '@strudel/core';
import {
  superdough,
  getAudioContext,
  setLogger,
  rawdspOutput,
  setAudioContext,
  initAudio,
  setSuperdoughAudioController,
  resetGlobalEffects,
  errorLogger,
} from 'superdough';
import { SuperdoughAudioController } from 'superdough/superdoughoutput.mjs';
import { getExportCheckpoints, calculateContextLength } from './util.mjs';

const { Pattern, logger, repl } = strudel;

/**
 * @import { ExportCheckpoint } from '@strudel/core'
 */

setLogger(logger);

const hap2value = (hap) => {
  hap.ensureObjectValue();
  return hap.value;
};

// uses more precise, absolute t if available, see https://github.com/tidalcycles/strudel/pull/1004
export const webaudioOutput = (hap, t, cps) => {
  const hapDuration = hap.duration / cps;
  return superdough(hap2value(hap), t, hapDuration, cps, hap.whole?.begin.valueOf());
};

export async function renderPatternAudio(
  pattern,
  cps,
  begin,
  end,
  sampleRate,
  maxPolyphony,
  multiChannelOrbits,
  downloadName = undefined,
) {
  let audioContext = getAudioContext();
  await audioContext.close();

  const chunkSize = 1;

  const checkpoints = getExportCheckpoints(pattern, cps, begin, end, chunkSize);
  const contextLength = calculateContextLength(checkpoints, sampleRate);

  let channels = multiChannelOrbits ? 32 : 2;
  audioContext = new OfflineAudioContext(channels, contextLength, sampleRate);
  setAudioContext(audioContext);
  setSuperdoughAudioController(new SuperdoughAudioController(audioContext));
  await initAudio({
    maxPolyphony,
    multiChannelOrbits,
  });

  // Firefox currently doesn't support suspending an OfflineAudioContext,
  // so no chunked rendering. Bad performance, but at least it works.
  return (
    audioContext.suspend === undefined
      ? renderPatternAudioWhole(audioContext, pattern, checkpoints)
      : renderPatternAudioInChunks(audioContext, pattern, checkpoints)
  )
    .then((renderedBuffer) => {
      const blob = convertAudioBufferToBlob(renderedBuffer);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      downloadName = downloadName ? `${downloadName}.wav` : `${new Date().toISOString()}.wav`;
      a.download = `${downloadName}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    })
    .finally(async () => {
      setAudioContext(null);
      setSuperdoughAudioController(null);
      resetGlobalEffects();
    });
}

/**
 * Renders a whole pattern to an OfflineAudioContext in one go.
 * @global
 * @param {OfflineAudioContext} audioContext The OfflineAudioContext to render to
 * @param {Pattern} pattern The pattern to render
 * @param {ExportCheckpoint[]} checkpoints A list of checkpoints indicating the cps changes throughout the song
 * @returns {Promise<AudioBuffer>}
 */
async function renderPatternAudioWhole(audioContext, pattern, checkpoints) {
  logger(`[webaudio] preloading`);

  let seconds = 0;

  for (let i = 0; i < checkpoints.length - 1; i++) {
    const checkpointA = checkpoints[i];
    const checkpointB = checkpoints[i + 1];

    seconds += await scheduleHapsChunk(pattern, seconds, checkpointA, checkpointB);
  }

  logger('[webaudio] start rendering');

  return audioContext.startRendering();
}

/**
 * Renders a whole pattern to an OfflineAudioContext in small chunks.
 * Rendering in chunks provides better rendering performance by keeping the
 * overall audio graph smaller.
 *
 * Not suppoerted on Firefox
 * @global
 * @param {OfflineAudioContext} audioContext
 * @param {Pattern} pattern
 * @param {ExportCheckpoint[]} checkpoints
 * @returns {Promise<AudioBuffer>}
 */
async function renderPatternAudioInChunks(audioContext, pattern, checkpoints) {
  let renderPromise;

  // The grace period is used to suspend rendering before the next haps are scheduled.
  const gracePeriod = 1;

  logger('[webaudio] start rendering');

  let lastSuspend = 0;
  let seconds = 0;

  for (let i = 0; i < checkpoints.length - 1; i++) {
    const checkpointA = checkpoints[i];
    const checkpointB = checkpoints[i + 1];

    logger(`[webaudio] preloading cycles ${checkpointA.cycle} - ${checkpointB.cycle}`);

    seconds += await scheduleHapsChunk(pattern, seconds, checkpointA, checkpointB);

    const lastCycle = i === checkpoints.length - 2;

    if (lastSuspend < seconds - gracePeriod || lastCycle) {
      if (lastCycle) {
        logger(`[webaudio] rendering seconds ${lastSuspend} - ${seconds}`);
      } else {
        logger(`[webaudio] rendering seconds ${lastSuspend} - ${seconds - gracePeriod}`);
      }

      // According to the MDN docs, suspends should be scheduled while
      // the audioContext is not currently running for better precision.
      // So we schedule the suspend first, and await after resuming.
      let suspendPromise;
      if (!lastCycle) {
        suspendPromise = audioContext.suspend(seconds - gracePeriod);
        lastSuspend = seconds - gracePeriod;
      }

      if (renderPromise === undefined) {
        renderPromise = audioContext.startRendering();
      } else {
        await audioContext.resume();
      }

      if (suspendPromise !== undefined) {
        await suspendPromise;
      }
    }
  }

  logger('[webaudio] finish rendering');

  return renderPromise;
}

/**
 * Schedule all haps between 2 checkpoints
 * @global
 * @param {Pattern} pattern The pattern to render
 * @param {number} chunkStartTime The time in seconds where the chunk starts
 * @param {ExportCheckpoint} checkpointA The starting checkpoint of the chunk
 * @param {ExportCheckpoint} checkpointB The ending checkpoint of the chunk
 * @returns {number} The length of the scheduled chunk in seconds.
 */
async function scheduleHapsChunk(pattern, chunkStartTime, checkpointA, checkpointB) {
  // Calling superdough(...) in ascending onset time order is important
  // for controls that depend on the audio graph state like `cut`
  const haps = pattern
    .queryArc(checkpointA.cycle, checkpointB.cycle, { _cps: checkpointA.cps })
    .filter((hap) => hap.hasOnset())
    .sort((a, b) => a.whole.begin.valueOf() - b.whole.begin.valueOf());

  for (const hap of haps) {
    try {
      await superdough(
        hap2value(hap),
        (hap.whole.begin.valueOf() - checkpointA.cycle) / checkpointA.cps + chunkStartTime,
        hap.duration / checkpointA.cps,
        checkpointA.cps,
        (hap.whole?.begin.valueOf() - checkpointA.cycle) / checkpointA.cps + chunkStartTime,
      );
    } catch (err) {
      errorLogger(err, 'webaudio');
    }
  }

  return (checkpointB.cycle - checkpointA.cycle) / checkpointA.cps;
}

// Source - https://stackoverflow.com/a/62173861
// Posted by anthumchris, modified by community. See post 'Timeline' for change history
// Retrieved 2026-04-13, License - CC BY-SA 4.0

// Returns Uint8Array of WAV bytes
function getWavBytes(buffer, options) {
  const type = options.isFloat ? Float32Array : Uint16Array;
  const numFrames = buffer.byteLength / type.BYTES_PER_ELEMENT;

  const headerBytes = getWavHeader(Object.assign({}, options, { numFrames }));
  const wavBytes = new Uint8Array(headerBytes.length + buffer.byteLength);

  // prepend header, then add pcmBytes
  wavBytes.set(headerBytes, 0);
  wavBytes.set(new Uint8Array(buffer), headerBytes.length);

  return wavBytes;
}

// Source - https://stackoverflow.com/a/73184736
// Posted by VV75
// Retrieved 2026-04-13, License - CC BY-SA 4.0

function getWavHeader(options) {
  const numFrames = options.numFrames;
  const numChannels = options.numChannels || 2;
  const sampleRate = options.sampleRate || 44100;
  const bytesPerSample = options.isFloat ? 4 : 2;
  const format = options.isFloat ? 3 : 1;

  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;

  const buffer = new ArrayBuffer(44);
  const dv = new DataView(buffer);

  let p = 0;

  function writeString(s) {
    for (let i = 0; i < s.length; i++) {
      dv.setUint8(p + i, s.charCodeAt(i));
    }
    p += s.length;
  }

  function writeUint32(d) {
    dv.setUint32(p, d, true);
    p += 4;
  }

  function writeUint16(d) {
    dv.setUint16(p, d, true);
    p += 2;
  }

  writeString('RIFF'); // ChunkID
  writeUint32(dataSize + 36); // ChunkSize
  writeString('WAVE'); // Format
  writeString('fmt '); // Subchunk1ID
  writeUint32(16); // Subchunk1Size
  writeUint16(format); // AudioFormat https://i.sstatic.net/BuSmb.png
  writeUint16(numChannels); // NumChannels
  writeUint32(sampleRate); // SampleRate
  writeUint32(byteRate); // ByteRate
  writeUint16(blockAlign); // BlockAlign
  writeUint16(bytesPerSample * 8); // BitsPerSample
  writeString('data'); // Subchunk2ID
  writeUint32(dataSize); // Subchunk2Size

  return new Uint8Array(buffer);
}

function convertAudioBufferToBlob(audioBuffer) {
  let channelData = [],
    totalLength = 0,
    channelLength = 0;

  for (let i = 0; i < audioBuffer.numberOfChannels; i++) {
    channelData.push(audioBuffer.getChannelData(i));
    totalLength += channelData[i].length;
    if (i == 0) channelLength = channelData[i].length;
  }

  const interleaved = new Float32Array(totalLength);

  for (let src = 0, dst = 0; src < channelLength; src++, dst += audioBuffer.numberOfChannels) {
    for (let j = 0; j < audioBuffer.numberOfChannels; j++) {
      interleaved[dst + j] = channelData[j][src];
    }
  }

  // get WAV file bytes and audio params of your audio source
  const wavBytes = getWavBytes(interleaved.buffer, {
    isFloat: true, // floating point or 16-bit integer
    numChannels: audioBuffer.numberOfChannels,
    sampleRate: 48000,
  });
  const wav = new Blob([wavBytes], { type: 'audio/wav' });
  return wav;
}

export function webaudioRepl(options = {}) {
  const audioContext = options.audioContext ?? getAudioContext();
  setAudioContext(audioContext);
  options = {
    getTime: () => getAudioContext().currentTime,
    onSchedule: webaudioOutput,
    ...options,
  };
  return repl(options);
}

Pattern.prototype.rawdsp = function () {
  return this.onSchedule(rawdspOutput, 1);
};