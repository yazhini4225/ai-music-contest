/**
 * Decodes an audio file at the given URL into an AudioBuffer using AudioContext.
 * @param {string} url 
 * @param {AudioContext} audioCtx 
 * @returns {Promise<AudioBuffer>}
 */
async function getAudioBuffer(url, audioCtx) {
  const response = await fetch(url);
  const arrayBuffer = await response.arrayBuffer();
  // decodeAudioData handles mp3, wav, ogg, etc. natively in the browser
  return await audioCtx.decodeAudioData(arrayBuffer);
}

export async function mixAudioTracks(vocalUrl, synthUrl, drumsUrl, targetDuration = 180, vocalVolume = 1.0, synthVolume = 1.0, drumsVolume = 0.5) {
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  
  console.log("Fetching and decoding audio files...");
  const [vocalBuffer, synthBuffer, drumsBuffer] = await Promise.all([
    getAudioBuffer(vocalUrl, audioCtx),
    getAudioBuffer(synthUrl, audioCtx),
    getAudioBuffer(drumsUrl, audioCtx)
  ]);

  // Determine final song duration: vocals duration up to the target limit
  const duration = Math.min(vocalBuffer.duration, targetDuration);
  
  // Use same sample rate as the vocal buffer
  const sampleRate = vocalBuffer.sampleRate;
  const length = sampleRate * duration;
  
  // Create offline context for rendering
  const offlineCtx = new OfflineAudioContext(1, length, sampleRate); // Mono rendering is fine and smaller size

  // Create source nodes
  const vocalSource = offlineCtx.createBufferSource();
  vocalSource.buffer = vocalBuffer;
  
  const synthSource = offlineCtx.createBufferSource();
  synthSource.buffer = synthBuffer;
  synthSource.loop = true; // Loop backing track if it's shorter

  const drumsSource = offlineCtx.createBufferSource();
  drumsSource.buffer = drumsBuffer;
  drumsSource.loop = true;

  // --- VOCODER ENGINE SETUP ---
  // Center frequencies for a 10-band vocoder
  const bands = [150, 250, 400, 650, 1000, 1600, 2500, 4000, 6300, 10000];
  
  // WaveShaper curve for rectification (absolute value)
  const shaperCurve = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) {
    const x = (i - 32768) / 32768;
    shaperCurve[i] = Math.abs(x);
  }

  // Master vocoded synth gain node
  const vocoderOutput = offlineCtx.createGain();
  vocoderOutput.gain.setValueAtTime(synthVolume * 2.5, 0); // amplify vocoded chords

  bands.forEach(freq => {
    // 1. Modulator (Vocal) Bandpass Filter
    const modFilter = offlineCtx.createBiquadFilter();
    modFilter.type = 'bandpass';
    modFilter.frequency.setValueAtTime(freq, 0);
    modFilter.Q.setValueAtTime(5.0, 0);

    // 2. Carrier (Synth Chords) Bandpass Filter
    const carFilter = offlineCtx.createBiquadFilter();
    carFilter.type = 'bandpass';
    carFilter.frequency.setValueAtTime(freq, 0);
    carFilter.Q.setValueAtTime(5.0, 0);

    // 3. Rectifier (Waveshaper)
    const rectifier = offlineCtx.createWaveShaper();
    rectifier.curve = shaperCurve;

    // 4. Envelope Follower (Lowpass Filter at 25Hz to capture vocals energy)
    const envLowpass = offlineCtx.createBiquadFilter();
    envLowpass.type = 'lowpass';
    envLowpass.frequency.setValueAtTime(25, 0);

    // 5. Band Gain Node
    const bandGain = offlineCtx.createGain();
    bandGain.gain.setValueAtTime(0, 0);

    // Wire modulator: vocalSource -> modFilter -> rectifier -> envLowpass -> bandGain.gain
    vocalSource.connect(modFilter);
    modFilter.connect(rectifier);
    rectifier.connect(envLowpass);
    envLowpass.connect(bandGain.gain);

    // Wire carrier: synthSource -> carFilter -> bandGain -> vocoderOutput
    synthSource.connect(carFilter);
    carFilter.connect(bandGain);
    bandGain.connect(vocoderOutput);
  });

  // --- SIBILANCE / UNVOICED BYPASS (High-pass vocal bleed for consonant clarity) ---
  const sibilanceBypass = offlineCtx.createBiquadFilter();
  sibilanceBypass.type = 'highpass';
  sibilanceBypass.frequency.setValueAtTime(5500, 0);
  
  const sibilanceGain = offlineCtx.createGain();
  sibilanceGain.gain.setValueAtTime(0.12, 0); // Subtle blend
  
  vocalSource.connect(sibilanceBypass);
  sibilanceBypass.connect(sibilanceGain);
  sibilanceGain.connect(offlineCtx.destination);

  // --- SUBTLE LEAD WHISPER (Quiet clean vocals blended in background) ---
  const leadWhisperGain = offlineCtx.createGain();
  leadWhisperGain.gain.setValueAtTime(vocalVolume * 0.08, 0); // Very soft clean vocal bleed
  vocalSource.connect(leadWhisperGain);
  leadWhisperGain.connect(offlineCtx.destination);

  // --- DIRECT DRUMS (Not vocoded, remains clean and punchy) ---
  const drumsGain = offlineCtx.createGain();
  drumsGain.gain.setValueAtTime(drumsVolume, 0);
  drumsSource.connect(drumsGain);
  drumsGain.connect(offlineCtx.destination);

  // Connect vocoder output to destination
  vocoderOutput.connect(offlineCtx.destination);

  // --- GLOBAL FADE OUTS ---
  const fadeTime = 3.0; // 3 seconds fade out
  if (duration > fadeTime) {
    vocoderOutput.gain.setValueAtTime(synthVolume * 2.5, duration - fadeTime);
    vocoderOutput.gain.linearRampToValueAtTime(0, duration);

    drumsGain.gain.setValueAtTime(drumsVolume, duration - fadeTime);
    drumsGain.gain.linearRampToValueAtTime(0, duration);

    leadWhisperGain.gain.setValueAtTime(vocalVolume * 0.08, duration - fadeTime);
    leadWhisperGain.gain.linearRampToValueAtTime(0, duration);

    sibilanceGain.gain.setValueAtTime(0.12, duration - fadeTime);
    sibilanceGain.gain.linearRampToValueAtTime(0, duration);
  }

  // Start playback in the offline context
  vocalSource.start(0);
  synthSource.start(0);
  drumsSource.start(0);

  console.log("Offline rendering started with 10-band Vocoder engine...");
  const renderedBuffer = await offlineCtx.startRendering();
  
  // Close the initial context to free resources
  audioCtx.close();
  
  return renderedBuffer;
}

/**
 * Converts an AudioBuffer to a 16-bit PCM mono/stereo WAV Blob.
 * 
 * @param {AudioBuffer} buffer The AudioBuffer to convert
 * @returns {Blob} The WAV file blob
 */
export function audioBufferToWav(buffer) {
  const numOfChan = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // 1 = raw PCM (16-bit integer)
  const bitDepth = 16;
  
  let result;
  if (numOfChan === 2) {
    result = interleave(buffer.getChannelData(0), buffer.getChannelData(1));
  } else {
    result = buffer.getChannelData(0); // Mono is already flat
  }
  
  const bufferLength = result.length * 2;
  const wavBuffer = new ArrayBuffer(44 + bufferLength);
  const view = new DataView(wavBuffer);
  
  /* RIFF identifier */
  writeString(view, 0, 'RIFF');
  /* file length */
  view.setUint32(4, 36 + bufferLength, true);
  /* RIFF type */
  writeString(view, 8, 'WAVE');
  /* format chunk identifier */
  writeString(view, 12, 'fmt ');
  /* format chunk length */
  view.setUint32(16, 16, true);
  /* sample format (raw) */
  view.setUint16(20, format, true);
  /* channel count */
  view.setUint16(22, numOfChan, true);
  /* sample rate */
  view.setUint32(24, sampleRate, true);
  /* byte rate (sample rate * block align) */
  view.setUint32(28, sampleRate * numOfChan * (bitDepth / 8), true);
  /* block align (channel count * bytes per sample) */
  view.setUint16(32, numOfChan * (bitDepth / 8), true);
  /* bits per sample */
  view.setUint16(34, bitDepth, true);
  /* data chunk identifier */
  writeString(view, 36, 'data');
  /* data chunk length */
  view.setUint32(40, bufferLength, true);
  
  // Write the PCM audio samples
  floatTo16BitPCM(view, 44, result);
  
  return new Blob([view], { type: 'audio/wav' });
}

function interleave(inputL, inputR) {
  const length = inputL.length + inputR.length;
  const result = new Float32Array(length);
  
  let index = 0;
  let inputIndex = 0;
  
  while (index < length) {
    result[index++] = inputL[inputIndex];
    result[index++] = inputR[inputIndex];
    inputIndex++;
  }
  return result;
}

function floatTo16BitPCM(output, offset, input) {
  for (let i = 0; i < input.length; i++, offset += 2) {
    let s = Math.max(-1, Math.min(1, input[i]));
    output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}
