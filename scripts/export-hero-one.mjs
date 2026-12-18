// Exports the hero film as one set, straight from the video: node scripts/export-hero-one.mjs <video>
// Needs ffmpeg on PATH. Writes public/hero/film/: film.bin + film.json (the film), preview.bin + preview.json (a light
// copy that comes first), stills 001.webp, 003.webp … for browsers without WebCodecs, and 001.avif as the poster;
// and src/lib/hero-film.json. Nothing is sharpened, blurred or blended: the frames are the video's own, scaled down.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accessUnits, coarseToFine } from "./hero-units.mjs";

const input = process.argv[2];
if (!input) throw new Error("usage: node scripts/export-hero-one.mjs <video>");

/** Same as FILM in ScrollFilm.tsx */
export const SIZE = { width: 1920, height: 1080 };
const FILM = { ...SIZE, crf: 22, gop: 4, codec: "avc1.64002a", level: "4.2" }; // about 80 MB for 16.5 s at 60 fps: larger frames or shorter groups lagged (measured)
const PREVIEW = { width: 1280, height: 720, crf: 29, gop: 8, codec: "avc1.640020", level: "3.2" }; // sharp enough to stand in on large screens while the film comes
const STEP = 2; // every second frame as a still: STILLS in ScrollFilm.tsx
const scale = ({ width, height }) =>
  `scale=${width}:${height}:flags=lanczos+accurate_rnd+full_chroma_int:out_color_matrix=bt709:out_range=tv,format=yuv420p`;

const out = "public/hero/film";
const tmp = mkdtempSync(join(tmpdir(), "hero-one-"));
const next = `${out}.new`;
rmSync(next, { recursive: true, force: true });
mkdirSync(next, { recursive: true });
try {
  const encode = (name, s) => {
    const raw = join(tmp, `${name}.h264`);
    execFileSync("ffmpeg", [
      "-y", "-v", "error", "-i", input, "-an", "-vf", scale(s),
      "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
      "-c:v", "libx264", "-preset", "slow", "-profile:v", "high", "-level", s.level, "-crf", String(s.crf), "-tune", "film",
      "-g", String(s.gop), "-keyint_min", String(s.gop), "-sc_threshold", "0", "-bf", "0", "-refs", "1",
      "-x264-params", "repeat-headers=1:aud=0:slices=1:sliced-threads=0:open-gop=0",
      "-f", "h264", raw,
    ], { stdio: "inherit" });
    const units = accessUnits(readFileSync(raw));
    const order = coarseToFine(units.length, s.gop);
    writeFileSync(join(next, `${name}.bin`), Buffer.concat(order.map((i) => units[i])));
    const index = { codec: s.codec, width: s.width, height: s.height, gop: s.gop, order, sizes: order.map((i) => units[i].length) };
    writeFileSync(join(next, `${name}.json`), JSON.stringify(index));
    console.log(name, units.length, "frames,", (units.reduce((a, u) => a + u.length, 0) / 1e6).toFixed(1), "MB");
    return units.length;
  };
  const frames = encode("film", FILM);
  if (encode("preview", PREVIEW) !== frames) throw new Error("preview and film differ in length");

  // poster and stills, numbered from 001 like the frames
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", input, "-vf", scale(SIZE), "-frames:v", "1", "-c:v", "libaom-av1", "-still-picture", "1", "-crf", "20", "-cpu-used", "4", join(next, "001.avif")]);
  const stills = join(next, ".stills"); // same drive as the output, so the files can be renamed
  mkdirSync(stills);
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-i", input, "-an", "-vf", `select='not(mod(n\\,${STEP}))+eq(n\\,${frames - 1})',${scale(SIZE)}`,
    "-fps_mode", "passthrough", "-c:v", "libwebp", "-quality", "88", "-compression_level", "4", join(stills, "%04d.webp"),
  ], { stdio: "inherit" });
  const files = readdirSync(stills).sort();
  files.forEach((f, k) => {
    const n = Math.min(k * STEP, frames - 1);
    renameSync(join(stills, f), join(next, `${String(n + 1).padStart(3, "0")}.webp`));
  });

  // the film runs at its own pace through the scroll
  const pace = Array.from({ length: 65 }, (_, s) => +((s / 64) * (frames - 1)).toFixed(2));
  // the dev server may hold the file open for a moment (Windows): try again
  for (let t = 0; ; t++) {
    try {
      writeFileSync("src/lib/hero-film.json", JSON.stringify({ frames, pace }));
      break;
    } catch (e) {
      if (t > 40) throw e;
      execFileSync(process.execPath, ["-e", "setTimeout(()=>{},500)"]);
    }
  }

  rmSync(stills, { recursive: true, force: true });
  if (existsSync(out)) rmSync(out, { recursive: true });
  renameSync(next, out);
  console.log(`${frames} frames, ${files.length} stills`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
  rmSync(next, { recursive: true, force: true });
}
