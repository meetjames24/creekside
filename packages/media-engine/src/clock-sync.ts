/**
 * Lightweight NTP-style clock offset estimator over LiveKit DataChannels.
 * Keeps median of lowest-RTT samples to align multi-participant local tracks
 * within ~5–15 ms.
 */
export class ClockSyncClient {
  private samples: Array<{ offsetMs: number; rttMs: number }> = [];
  private readonly maxSamples = 12;

  recordSample(clientSentMs: number, hostReceivedMs: number, clientReceivedMs: number): void {
    const rttMs = Math.max(0, clientReceivedMs - clientSentMs);
    const estimatedHostNow = hostReceivedMs + rttMs / 2;
    const offsetMs = estimatedHostNow - clientReceivedMs;

    this.samples.push({ offsetMs, rttMs });
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
  }

  getOffsetMs(): number {
    if (this.samples.length === 0) return 0;
    const sortedByRtt = [...this.samples].sort((a, b) => a.rttMs - b.rttMs);
    const bestHalf = sortedByRtt.slice(0, Math.max(1, Math.ceil(sortedByRtt.length / 2)));
    const offsets = bestHalf.map((s) => s.offsetMs).sort((a, b) => a - b);
    return offsets[Math.floor(offsets.length / 2)] ?? 0;
  }

  getBestRttMs(): number {
    if (this.samples.length === 0) return 0;
    return Math.min(...this.samples.map((s) => s.rttMs));
  }

  nowHostMs(): number {
    return Date.now() + this.getOffsetMs();
  }
}
