import type { ClipMarker } from "./index";

export interface TimelineTrackInput {
  id: string;
  name: string;
  filename: string;
  kind: "video" | "audio" | "screen" | "media";
  durationMs: number;
  startOffsetMs: number;
  width?: number;
  height?: number;
  fps?: number;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function msToRational(ms: number, fps = 30): string {
  const frames = Math.max(0, Math.round((ms / 1000) * fps));
  return `${frames * 100}/${fps * 100}s`;
}

/**
 * Generates a Final Cut Pro / DaVinci Resolve / Premiere Pro compatible
 * FCPXML v1.10 project with all participant tracks pre-aligned by their
 * calibrated `startOffsetMs` and all live clip markers embedded on the timeline.
 */
export function generateFcpxml(params: {
  episodeTitle: string;
  takeId: string;
  fps?: number;
  width?: number;
  height?: number;
  tracks: TimelineTrackInput[];
  markers: ClipMarker[];
}): string {
  const fps = params.fps ?? 30;
  const width = params.width ?? 3840;
  const height = params.height ?? 2160;
  const totalDurationMs = Math.max(
    1000,
    ...params.tracks.map((t) => Math.max(0, t.startOffsetMs) + Math.max(1000, t.durationMs))
  );

  const assetsXml = params.tracks
    .map((t, idx) => {
      const assetId = `r${idx + 2}`;
      const dur = msToRational(Math.max(1000, t.durationMs), fps);
      const hasVideo = t.kind === "video" || t.kind === "screen" ? "1" : "0";
      return `    <asset id="${assetId}" name="${escapeXml(
        t.name
      )}" start="0s" duration="${dur}" hasVideo="${hasVideo}" hasAudio="1" format="r1">
      <media-rep kind="original-media" src="file://./${encodeURIComponent(
        t.filename
      )}" />
    </asset>`;
    })
    .join("\n");

  const clipsXml = params.tracks
    .map((t, idx) => {
      const assetId = `r${idx + 2}`;
      const offset = msToRational(Math.max(0, t.startOffsetMs), fps);
      const dur = msToRational(Math.max(1000, t.durationMs), fps);
      const laneAttr = idx === 0 ? "" : ` lane="${idx}"`;
      return `          <asset-clip ref="${assetId}"${laneAttr} offset="${offset}" name="${escapeXml(
        t.name
      )}" duration="${dur}" start="0s" />`;
    })
    .join("\n");

  const markersXml = params.markers
    .map((m) => {
      const start = msToRational(m.timestampMs, fps);
      return `          <marker start="${start}" duration="100/${fps * 100}s" value="${escapeXml(
        m.label
      )}" note="Marked by ${escapeXml(m.createdBy)}" />`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="FFVideoFormat${height}p${fps}" frameDuration="100/${fps * 100}s" width="${width}" height="${height}" />
${assetsXml}
  </resources>
  <library>
    <event name="${escapeXml(params.episodeTitle)}">
      <project name="${escapeXml(params.episodeTitle)} (${escapeXml(params.takeId)})">
        <sequence format="r1" duration="${msToRational(
          totalDurationMs,
          fps
        )}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
            <gap name="Master Sync Spine" offset="0s" duration="${msToRational(
              totalDurationMs,
              fps
            )}" start="0s">
${clipsXml}
${markersXml}
            </gap>
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
}

/**
 * Generates clean YouTube / Podcast chapter timestamps from live clip markers.
 */
export function generateChaptersTxt(markers: ClipMarker[]): string {
  const lines = ["00:00 Intro"];
  const sorted = [...markers].sort((a, b) => a.timestampMs - b.timestampMs);
  for (const m of sorted) {
    const totalSec = Math.max(0, Math.floor(m.timestampMs / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const ts =
      hrs > 0
        ? `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
        : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    lines.push(`${ts} ${m.label}`);
  }
  return lines.join("\n") + "\n";
}

/**
 * Generates a ready-to-run FFmpeg composite render command for local Mac
 * (VideoToolbox) or Linux (libx264) with -16 LUFS broadcast loudness mastering.
 */
export function generateFfmpegCompositeCommand(params: {
  filenames: string[];
  aspect: "16:9" | "9:16";
  outputName: string;
}): string {
  const inputs = params.filenames.map((f) => `-i "${f}"`).join(" ");
  const isVertical = params.aspect === "9:16";
  const count = params.filenames.length;

  if (count <= 1) {
    const scale = isVertical
      ? "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920"
      : "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2";
    return `ffmpeg ${inputs} -vf "${scale}" -af "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11" -c:v libx264 -crf 18 -preset fast -c:a aac -b:a 256k "${params.outputName}"`;
  }

  const tileFilter = isVertical
    ? "[0:v]scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[v0];[1:v]scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[v1];[v0][v1]vstack=inputs=2[vout]"
    : "[0:v]scale=960:1080:force_original_aspect_ratio=increase,crop=960:1080[v0];[1:v]scale=960:1080:force_original_aspect_ratio=increase,crop=960:1080[v1];[v0][v1]hstack=inputs=2[vout]";

  return `ffmpeg ${inputs} -filter_complex "${tileFilter};[0:a][1:a]amix=inputs=2:duration=longest,highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11[aout]" -map "[vout]" -map "[aout]" -c:v libx264 -crf 18 -preset fast -c:a aac -b:a 256k "${params.outputName}"`;
}
