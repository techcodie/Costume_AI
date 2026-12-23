/**
 * A TINY WAV, MADE IN CODE (0246 voice notes): silence, 8-bit mono, `seconds` long — never a recording of anybody.
 * When `words` is given they ride in a chunk of the file's own, which a player skips and the API's fake transcriber
 * reads as what was said (apps/api/src/transcription/clip.ts, FAKE_SPEECH_MARK). Passed to setInputFiles as a
 * buffer, so no sound file is kept in the repository.
 */
const FAKE_SPEECH_MARK = 'FAKE-SPEECH:';

export function tinyWav(seconds: number, words?: string, rate = 8000): Buffer {
  const data = Buffer.alloc(Math.round(seconds * rate), 0x80);
  const fmt = Buffer.alloc(24);
  fmt.write('fmt ', 0, 'latin1');
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8); // PCM
  fmt.writeUInt16LE(1, 10); // mono
  fmt.writeUInt32LE(rate, 12);
  fmt.writeUInt32LE(rate, 16); // one byte a sample
  fmt.writeUInt16LE(1, 20);
  fmt.writeUInt16LE(8, 22);
  const chunks: Buffer[] = [fmt];
  if (words !== undefined) {
    let said = Buffer.from(`${FAKE_SPEECH_MARK}${words}\u0000`, 'utf8');
    if (said.length % 2 === 1) said = Buffer.concat([said, Buffer.alloc(1)]);
    const head = Buffer.alloc(8);
    head.write('note', 0, 'latin1');
    head.writeUInt32LE(said.length, 4);
    chunks.push(head, said);
  }
  const dataHead = Buffer.alloc(8);
  dataHead.write('data', 0, 'latin1');
  dataHead.writeUInt32LE(data.length, 4);
  chunks.push(dataHead, data);
  const body = Buffer.concat(chunks);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'latin1');
  riff.writeUInt32LE(4 + body.length, 4);
  riff.write('WAVE', 8, 'latin1');
  return Buffer.concat([riff, body]);
}
