import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { readObject } from "@/lib/storage";
import { JobError } from "@/lib/jobs/queue";
import type { Asset } from "@/lib/db/schema";

/**
 * FFmpeg-backed media processing used by the worker (never inside an HTTP
 * request). All paths are local temp files created per job and cleaned up.
 */

const FONT_CANDIDATES = [
  "/usr/share/fonts/opensans/OpenSans-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
  "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
];

let cachedFont: string | null | undefined;

export async function findFont(): Promise<string> {
  if (cachedFont !== undefined) {
    if (!cachedFont) throw new JobError("No usable font was found for text overlays on this server.", "font_missing");
    return cachedFont;
  }
  for (const candidate of FONT_CANDIDATES) {
    try {
      await fs.access(candidate);
      cachedFont = candidate;
      return candidate;
    } catch {
      /* next */
    }
  }
  cachedFont = null;
  throw new JobError(
    "No font was found for rendering text overlays. Install DejaVu Sans or Open Sans on the server.",
    "font_missing",
  );
}

export function resolutionFor(aspectRatio: string, quality: "480p" | "720p" | "1080p" = "720p") {
  const heights = { "480p": 480, "720p": 720, "1080p": 1080 } as const;
  const sizes: Record<string, [number, number]> = {
    "16:9": [16, 9],
    "9:16": [9, 16],
    "1:1": [1, 1],
    "4:5": [4, 5],
    "4:3": [4, 3],
    "3:2": [3, 2],
    "2:3": [2, 3],
    "3:4": [3, 4],
  };
  const ratio = sizes[aspectRatio] ?? sizes["16:9"]!;
  const base = heights[quality];
  let width: number;
  let height: number;
  if (ratio[0] >= ratio[1]) {
    height = base;
    width = Math.round((base * ratio[0]) / ratio[1]);
  } else {
    width = base;
    height = Math.round((base * ratio[1]) / ratio[0]);
  }
  // Keep even dimensions for H.264.
  return { width: width - (width % 2), height: height - (height % 2) };
}

export async function runFfmpeg(
  args: string[],
  opts: {
    durationSeconds?: number;
    timeoutMs?: number;
    onProgress?: (percent: number) => Promise<void> | void;
  } = {},
): Promise<void> {
  const font = await findFont();
  void font;
  return new Promise((resolve, reject) => {
    const child = spawn(
      "ffmpeg",
      ["-hide_banner", "-nostdin", "-y", "-progress", "pipe:1", "-nostats", ...args],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

    let stderr = "";
    let stdoutBuffer = "";
    let settled = false;
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      if (!settled) {
        settled = true;
        reject(new JobError("Media processing timed out.", "ffmpeg_timeout", true));
      }
    }, opts.timeoutMs ?? 15 * 60 * 1000);

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdoutBuffer += chunk;
      const lines = stdoutBuffer.split("\n");
      stdoutBuffer = lines.pop() ?? "";
      for (const line of lines) {
        const [key, value] = line.trim().split("=");
        if (key === "out_time_ms" && opts.durationSeconds && opts.onProgress) {
          const seconds = Number(value) / 1_000_000;
          if (Number.isFinite(seconds)) {
            const percent = Math.max(1, Math.min(97, Math.round((seconds / opts.durationSeconds) * 100)));
            void opts.onProgress(percent);
          }
        }
      }
    });

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-6000);
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      if (!settled) {
        settled = true;
        reject(
          new JobError(
            error.message.includes("ENOENT")
              ? "FFmpeg is not installed on this server."
              : `Could not start FFmpeg: ${error.message}`,
            "ffmpeg_missing",
          ),
        );
      }
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      if (settled) return;
      settled = true;
      if (code === 0) resolve();
      else {
        reject(
          new JobError(
            `Media processing failed: ${lastFfmpegError(stderr)}`,
            "ffmpeg_failed",
          ),
        );
      }
    });
  });
}

function lastFfmpegError(stderr: string): string {
  const lines = stderr
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !l.startsWith("frame=") && !l.startsWith("size="));
  return (lines[lines.length - 1] ?? "unknown FFmpeg error").slice(0, 500);
}

export async function createWorkspace(): Promise<string> {
  const dir = path.join(os.tmpdir(), `mja-${randomUUID()}`);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export async function cleanupWorkspace(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
}

export async function materializeAsset(asset: Asset, dir: string, label?: string): Promise<string> {
  const ext = asset.storageKey.split(".").pop() ?? "bin";
  const filename = `${label ?? asset.id.slice(0, 8)}.${ext}`;
  const target = path.join(dir, filename);
  const data = await readObject(asset.storageKey);
  await fs.writeFile(target, data);
  return target;
}

export async function probeDuration(file: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      file,
    ]);
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.on("error", () => reject(new JobError("ffprobe is not available on this server.", "ffprobe_missing")));
    child.on("close", (code) => {
      const value = Number.parseFloat(out.trim());
      if (code === 0 && Number.isFinite(value)) resolve(value);
      else reject(new JobError("Could not read media duration.", "probe_failed"));
    });
  });
}

/* --------------------------- Text escaping ------------------------------- */

export async function writeDrawTextFile(dir: string, id: string, text: string): Promise<string> {
  const file = path.join(dir, `text-${id}.txt`);
  await fs.writeFile(file, text.slice(0, 500), "utf8");
  return file;
}

function escapeFilterPath(file: string): string {
  return file.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

function drawTextFilter(opts: {
  fontFile: string;
  textFile: string;
  fontSize: number;
  color: string;
  position: "top" | "center" | "bottom";
  enable?: string;
}): string {
  const y =
    opts.position === "top"
      ? "h*0.08"
      : opts.position === "center"
        ? "(h-text_h)/2"
        : "h-text_h-h*0.1";
  return [
    "drawtext",
    `fontfile='${escapeFilterPath(opts.fontFile)}'`,
    `textfile='${escapeFilterPath(opts.textFile)}'`,
    "expansion=none",
    `fontcolor=${opts.color}`,
    `fontsize=${opts.fontSize}`,
    "x=(w-text_w)/2",
    `y=${y}`,
    "box=1",
    "boxcolor=black@0.55",
    "boxborderw=18",
    "line_spacing=8",
    `shadowcolor=black@0.6`,
    "shadowx=2",
    "shadowy=2",
    opts.enable ? `enable='${opts.enable}'` : "",
  ]
    .filter(Boolean)
    .join(":");
}

/* ------------------------------ Editor ---------------------------------- */

export interface TimelineClip {
  path: string;
  kind: "video" | "image";
  start: number;
  end: number;
  transition?: "none" | "fade";
  volume?: number;
}

export interface TimelineOverlay {
  text: string;
  start: number;
  end: number;
  position: "top" | "center" | "bottom";
  fontSize: number;
  color: string;
}

export interface TimelineAudio {
  path: string;
  volume: number;
  start: number;
}

export async function renderTimeline(opts: {
  clips: TimelineClip[];
  overlays: TimelineOverlay[];
  audio: TimelineAudio[];
  width: number;
  height: number;
  fps?: number;
  outPath: string;
  workspace: string;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<{ durationSeconds: number }> {
  if (!opts.clips.length) {
    throw new JobError("Add at least one clip before exporting.", "empty_timeline");
  }
  const { width: W, height: H } = opts;
  const fps = opts.fps ?? 30;
  const font = await findFont();
  const args: string[] = [];
  const filter: string[] = [];

  let total = 0;
  opts.clips.forEach((clip, i) => {
    const dur = Math.max(0.2, clip.end - clip.start);
    total += dur;
    if (clip.kind === "image") {
      args.push("-loop", "1", "-t", dur.toFixed(3), "-i", clip.path);
    } else {
      args.push("-i", clip.path);
    }

    const trim =
      clip.kind === "image"
        ? `trim=duration=${dur.toFixed(3)}`
        : `trim=start=${clip.start.toFixed(3)}:end=${clip.end.toFixed(3)}`;
    const fades =
      clip.transition === "fade" && dur > 0.9
        ? `fade=t=in:st=0:d=0.35,fade=t=out:st=${(dur - 0.35).toFixed(3)}:d=0.35,`
        : "";
    filter.push(
      `[${i}:v]${trim},setpts=PTS-STARTPTS,${fades}scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${fps}[v${i}]`,
    );
  });

  if (opts.clips.length === 1) {
    filter.push(`[v0]null[vc]`);
  } else {
    const inputs = opts.clips.map((_, i) => `[v${i}]`).join("");
    filter.push(`${inputs}concat=n=${opts.clips.length}:v=1:a=0[vc]`);
  }

  let current = "vc";
  for (let i = 0; i < opts.overlays.length; i++) {
    const overlay = opts.overlays[i]!;
    const textFile = await writeDrawTextFile(opts.workspace, `ov-${i}`, overlay.text);
    const label = `vo${i}`;
    filter.push(
      `[${current}]${drawTextFilter({
        fontFile: font,
        textFile,
        fontSize: Math.round((overlay.fontSize / 720) * H),
        color: overlay.color.startsWith("#") ? `0x${overlay.color.slice(1)}` : overlay.color,
        position: overlay.position,
        enable: `between(t,${overlay.start.toFixed(3)},${overlay.end.toFixed(3)})`,
      })}[${label}]`,
    );
    current = label;
  }
  if (opts.overlays.length > 0) {
    filter.push(`[${current}]null[vout]`);
  } else {
    filter.push(`[vc]null[vout]`);
  }

  const audioInputStart = opts.clips.length;
  const hasAudio = opts.audio.length > 0;
  if (hasAudio) {
    const labels: string[] = [];
    opts.audio.forEach((track, j) => {
      args.push("-i", track.path);
      const label = `a${j}`;
      const delay = Math.max(0, Math.round(track.start * 1000));
      filter.push(
        `[${audioInputStart + j}:a]volume=${track.volume ?? 1},adelay=${delay}|${delay},apad,atrim=0:${total.toFixed(3)}[${label}]`,
      );
      labels.push(`[${label}]`);
    });
    if (labels.length === 1) {
      filter.push(`${labels[0]}anull[aout]`);
    } else {
      filter.push(`${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=longest,atrim=0:${total.toFixed(3)}[aout]`);
    }
  }

  args.push(
    "-filter_complex",
    filter.join(";"),
    "-map",
    "[vout]",
    ...(hasAudio ? ["-map", "[aout]"] : []),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "21",
    "-pix_fmt",
    "yuv420p",
    ...(hasAudio ? ["-c:a", "aac", "-b:a", "160k"] : []),
    "-movflags",
    "+faststart",
    "-t",
    total.toFixed(3),
    opts.outPath,
  );

  await runFfmpeg(args, {
    durationSeconds: total,
    onProgress: opts.onProgress,
  });
  return { durationSeconds: total };
}

/* ----------------------------- Animation -------------------------------- */

export interface AnimationSceneInput {
  imagePath?: string;
  audioPath?: string;
  text?: string;
  duration: number;
  motion: "none" | "zoom-in" | "zoom-out" | "pan";
}

export async function renderAnimation(opts: {
  scenes: AnimationSceneInput[];
  width: number;
  height: number;
  outPath: string;
  workspace: string;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<{ durationSeconds: number }> {
  if (!opts.scenes.length) throw new JobError("Add at least one scene before rendering.", "empty_timeline");
  const { width: W, height: H } = opts;
  const fps = 30;
  const font = await findFont();
  const args: string[] = [];
  const filter: string[] = [];
  let total = 0;
  const narrations: { inputIndex: number; start: number }[] = [];
  let inputIndex = 0;

  for (let i = 0; i < opts.scenes.length; i++) {
    const scene = opts.scenes[i]!;
    const dur = Math.max(1, scene.duration);
    const start = total;
    total += dur;

    let videoIndex: number;
    if (scene.imagePath) {
      args.push("-loop", "1", "-t", dur.toFixed(3), "-i", scene.imagePath);
      videoIndex = inputIndex++;
    } else {
      args.push("-f", "lavfi", "-t", dur.toFixed(3), "-i", `color=c=0x14151b:s=${W}x${H}:r=${fps}`);
      videoIndex = inputIndex++;
    }

    if (scene.audioPath) {
      args.push("-i", scene.audioPath);
      narrations.push({ inputIndex: inputIndex++, start });
    }

    const zoom =
      scene.motion === "zoom-in"
        ? `zoompan=z='min(1+0.0007*on,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${fps}`
        : scene.motion === "zoom-out"
          ? `zoompan=z='max(1.18-0.0007*on,1)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${fps}`
          : scene.motion === "pan"
            ? `zoompan=z='1.12':x='(iw-iw/zoom)*on/${Math.round(dur * fps)}':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${fps}`
            : "";

    const scale =
      scene.motion === "none"
        ? `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black`
        : `scale=${Math.round(W * 1.25)}:${Math.round(H * 1.25)}:force_original_aspect_ratio=increase,crop=${Math.round(W * 1.25)}:${Math.round(H * 1.25)},${zoom}`;

    let chain = `[${videoIndex}:v]${scale},setsar=1,fps=${fps},trim=duration=${dur.toFixed(3)},setpts=PTS-STARTPTS`;
    if (scene.text) {
      const textFile = await writeDrawTextFile(opts.workspace, `scene-${i}`, scene.text);
      chain += `,${drawTextFilter({
        fontFile: font,
        textFile,
        fontSize: Math.round(H * 0.045),
        color: "white",
        position: "bottom",
      })}`;
    }
    chain += `,format=yuv420p[v${i}]`;
    filter.push(chain);
  }

  if (opts.scenes.length === 1) {
    filter.push(`[v0]null[vout]`);
  } else {
    filter.push(
      `${opts.scenes.map((_, i) => `[v${i}]`).join("")}concat=n=${opts.scenes.length}:v=1:a=0[vout]`,
    );
  }

  // Continuous silent bed; narration clips are delayed to their scene start.
  args.push("-f", "lavfi", "-t", total.toFixed(3), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  const silentIndex = inputIndex++;
  const audioParts = [`[${silentIndex}:a]volume=1[a-base]`];
  const mixLabels = ["[a-base]"];
  narrations.forEach((narration, j) => {
    const delay = Math.round(narration.start * 1000);
    audioParts.push(
      `[${narration.inputIndex}:a]volume=1,adelay=${delay}|${delay},apad[a-n${j}]`,
    );
    mixLabels.push(`[a-n${j}]`);
  });
  filter.push(`${audioParts.join(";")};${mixLabels.join("")}amix=inputs=${mixLabels.length}:normalize=0:duration=longest,atrim=0:${total.toFixed(3)}[aout]`);

  args.push(
    "-filter_complex",
    filter.join(";"),
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "21",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "+faststart",
    "-t",
    total.toFixed(3),
    opts.outPath,
  );

  await runFfmpeg(args, { durationSeconds: total, onProgress: opts.onProgress });
  return { durationSeconds: total };
}

/* ------------------------------ Clip export ----------------------------- */

export async function exportClip(opts: {
  inputPath: string;
  start: number;
  end: number;
  width: number;
  height: number;
  outPath: string;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<{ durationSeconds: number }> {
  const duration = Math.max(0.5, opts.end - opts.start);
  await runFfmpeg(
    [
      "-ss",
      opts.start.toFixed(3),
      "-i",
      opts.inputPath,
      "-t",
      duration.toFixed(3),
      "-vf",
      `scale=${opts.width}:${opts.height}:force_original_aspect_ratio=decrease,pad=${opts.width}:${opts.height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1`,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "21",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      opts.outPath,
    ],
    { durationSeconds: duration, onProgress: opts.onProgress },
  );
  return { durationSeconds: duration };
}

/* --------------------------- Analysis helpers --------------------------- */

export async function extractAudio(inputPath: string, outPath: string): Promise<void> {
  await runFfmpeg([
    "-i",
    inputPath,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "96k",
    outPath,
  ], { durationSeconds: undefined });
}

export async function detectSilences(
  inputPath: string,
): Promise<{ start: number; end: number }[]> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-hide_banner",
      "-nostdin",
      "-i",
      inputPath,
      "-af",
      "silencedetect=noise=-35dB:d=0.7",
      "-f",
      "null",
      "-",
    ]);
    let stderr = "";
    child.stderr.on("data", (c: Buffer) => (stderr = (stderr + c.toString()).slice(-100_000)));
    child.on("error", () => reject(new JobError("Could not analyze audio.", "ffmpeg_missing")));
    child.on("close", () => {
      const silences: { start: number; end: number }[] = [];
      const regex = /silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(stderr))) {
        silences.push({ start: Number(match[1]), end: Number(match[2]) });
      }
      resolve(silences);
    });
  });
}

export async function makeThumbnail(
  inputPath: string,
  outPath: string,
  atSeconds = 1,
): Promise<void> {
  await runFfmpeg([
    "-ss",
    String(Math.max(0, atSeconds)),
    "-i",
    inputPath,
    "-frames:v",
    "1",
    "-vf",
    "scale=640:-2",
    "-q:v",
    "3",
    outPath,
  ]);
}
