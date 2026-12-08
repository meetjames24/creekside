/**
 * Uncompressed 48 kHz 16-bit PCM WAV Audio Recorder.
 *
 * Captures studio-grade uncompressed audio directly from the local microphone
 * stream, completely independent of video frame drops or WebRTC Opus compression.
 */
export class WavAudioRecorder {
  private audioCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private pcmChunks: Int16Array[] = [];
  private sampleRate = 48000;
  private totalSamples = 0;

  start(stream: MediaStream): void {
    if (stream.getAudioTracks().length === 0) return;
    this.pcmChunks = [];
    this.totalSamples = 0;

    const audioCtx = new AudioContext({ sampleRate: 48000 });
    this.sampleRate = audioCtx.sampleRate;
    const source = audioCtx.createMediaStreamSource(stream);
    // Mono studio vocal track (4096-sample frames for low CPU overhead)
    const processor = audioCtx.createScriptProcessor(4096, 1, 1);

    processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) {
        const s = Math.max(-1, Math.min(1, input[i] ?? 0));
        pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      this.pcmChunks.push(pcm);
      this.totalSamples += pcm.length;
    };

    source.connect(processor);
    processor.connect(audioCtx.destination);

    this.audioCtx = audioCtx;
    this.source = source;
    this.processor = processor;
  }

  async stop(): Promise<Blob | null> {
    if (!this.audioCtx) return null;
    this.processor?.disconnect();
    this.source?.disconnect();
    await this.audioCtx.close().catch(() => {});
    this.audioCtx = null;
    this.processor = null;
    this.source = null;

    if (this.totalSamples === 0) return null;
    return this.encodeWav(this.pcmChunks, this.totalSamples, this.sampleRate);
  }

  private encodeWav(
    chunks: Int16Array[],
    totalSamples: number,
    sampleRate: number
  ): Blob {
    const dataByteLength = totalSamples * 2;
    const buffer = new ArrayBuffer(44 + dataByteLength);
    const view = new DataView(buffer);

    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataByteLength, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // Linear PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // Byte rate
    view.setUint16(32, 2, true); // Block align
    view.setUint16(34, 16, true); // Bits per sample
    writeStr(36, "data");
    view.setUint32(40, dataByteLength, true);

    let offset = 44;
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.length; i++) {
        view.setInt16(offset, chunk[i]!, true);
        offset += 2;
      }
    }

    return new Blob([buffer], { type: "audio/wav" });
  }
}
