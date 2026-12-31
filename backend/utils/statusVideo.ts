import ffmpeg from "fluent-ffmpeg";
import ffmpegPath from "ffmpeg-static";
import ffprobeInstaller from "@ffprobe-installer/ffprobe";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

if (ffmpegPath) ffmpeg.setFfmpegPath(ffmpegPath);
if (ffprobeInstaller?.path) ffmpeg.setFfprobePath(ffprobeInstaller.path);

const SEGMENT_SECONDS = 30;
const MAX_SEGMENTS = 4; // Up to 120 seconds split into 4x 30s WhatsApp Status posts
const DIRECT_MAX_BYTES = 14 * 1024 * 1024;

function resolveLocalUploadPath(mediaRef: string): string | null {
  if (!mediaRef) return null;
  if (fs.existsSync(mediaRef)) return mediaRef;
  const idx = mediaRef.indexOf("/uploads/");
  if (idx >= 0) {
    const filename = path.basename(mediaRef.slice(idx + "/uploads/".length).split("?")[0]);
    const localPath = path.join(process.cwd(), "uploads", filename);
    if (fs.existsSync(localPath)) return localPath;
  }
  return null;
}

function getVideoDuration(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, meta) => {
      if (err) return resolve(0);
      const dur = Number(meta?.format?.duration || 0);
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    });
  });
}

function transcodeSegment(inputPath: string, outputPath: string, startSec: number, durationSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .setStartTime(startSec)
      .setDuration(durationSec)
      .outputOptions([
        "-c:v libx264",
        "-preset veryfast",
        "-crf 28",
        "-vf scale='min(720,iw)':-2",
        "-c:a aac",
        "-b:a 96k",
        "-movflags +faststart",
        "-y",
      ])
      .on("end", () => resolve())
      .on("error", (err) => reject(err))
      .save(outputPath);
  });
}

/**
 * Prepares a WhatsApp Status video matching WhatsApp's own 30-second rule:
 * - If <= 30s and <= 14 MB: sends original directly (zero CPU overhead).
 * - Otherwise: compresses to lightweight 720p H.264 MP4 and splits into 30s parts (max 4 parts / 2 min).
 */
export async function prepareStatusVideoSegments(mediaRef: string): Promise<{
  segments: string[];
  cleanup: () => void;
}> {
  const localPath = resolveLocalUploadPath(mediaRef);
  if (!localPath) {
    return { segments: [mediaRef], cleanup: () => {} };
  }

  let sizeBytes = 0;
  try {
    sizeBytes = fs.statSync(localPath).size;
  } catch {
    return { segments: [mediaRef], cleanup: () => {} };
  }

  const duration = await getVideoDuration(localPath);
  if ((duration === 0 || duration <= SEGMENT_SECONDS + 1) && sizeBytes <= DIRECT_MAX_BYTES) {
    return { segments: [localPath], cleanup: () => {} };
  }

  const effectiveDuration = duration > 0 ? duration : SEGMENT_SECONDS;
  const partCount = Math.min(MAX_SEGMENTS, Math.max(1, Math.ceil(effectiveDuration / SEGMENT_SECONDS)));
  const tempDir = path.join(os.tmpdir(), `agentx-status-${randomUUID()}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const cleanup = () => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  };

  try {
    const segments: string[] = [];
    for (let i = 0; i < partCount; i++) {
      const startSec = i * SEGMENT_SECONDS;
      const segDur = Math.min(SEGMENT_SECONDS, effectiveDuration - startSec);
      if (segDur <= 0.5 && i > 0) break;
      const outPath = path.join(tempDir, `part_${i + 1}.mp4`);
      await transcodeSegment(localPath, outPath, startSec, Math.max(1, segDur));
      segments.push(outPath);
    }
    return { segments: segments.length ? segments : [localPath], cleanup };
  } catch (err) {
    console.warn("[StatusVideo] ffmpeg processing failed, falling back to original:", (err as Error)?.message || err);
    cleanup();
    return { segments: [localPath], cleanup: () => {} };
  }
}
