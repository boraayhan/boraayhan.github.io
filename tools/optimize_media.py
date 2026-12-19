"""Build browser-ready hero videos and posters from the original clips.

Requires FFmpeg with libx264 and libwebp. Run from any directory:
    python tools/optimize_media.py
    python tools/optimize_media.py --ffmpeg /path/to/ffmpeg

Originals remain untouched. Desktop videos fit within 1280x720 without
upscaling. Mobile videos use 432x768 tracked crops with centered fallbacks.
The tracked FRC edit skips the opening volley. Bitrate caps keep visually
noisy clips within a useful download size.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
import subprocess


ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "assets" / "cover_video"
SOURCES = (
    "tar_drone_flight.mov",
    "shooting_targeting_algorithm.MOV",
    "einstein_lidar.mp4",
    "flight_controls_demo.mov",
    "ARIA_goofing_off.MOV",
    "uav_cad.mp4",
)
DESKTOP_FILTER = (
    "scale=w='min(1280,iw)':h='min(720,ih)':"
    "force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos"
)
MOBILE_CROP = "crop=w='min(iw,ih*9/16)':h='min(ih,iw*16/9)'"
MOBILE_SCALE = "scale=432:768:flags=lanczos"
MOBILE_FILTER = f"{MOBILE_CROP},{MOBILE_SCALE}"


def pan(start, end, distance):
    """Smoothstep displacement in source pixels, timed before playback speedup."""
    u = f"clip((t-{start})/({end}-{start}),0,1)"
    return f"({distance})*{u}*{u}*(3-2*{u})"


# Fixed-size windows. Move just one axis and leave space for the title on the right.
MOBILE_CROPS = {
    # Establish the pilot, then pan right and let the drone climb in frame.
    "tar_drone_flight.mov": f"crop=594:1056:'390+{pan(0.33, 2.94, 536)}':12",
    # Trim after the pan calculation so its keyframes stay in source time.
    "shooting_targeting_algorithm.MOV": (
        f"crop=608:1080:'548+{pan(2.32, 4.10, 762)}-{pan(4.14, 4.94, 352)}':0"
        ",trim=start=2.25,setpts=PTS-STARTPTS"
    ),
    # Follow the bright structure through the orbit, then reveal the return path.
    "einstein_lidar.mp4": (
        f"crop=554:984:'804-{pan(0, 3.25, 310)}+{pan(4.4, 8, 184)}':0"
    ),
}


def run(command):
    result = subprocess.run(command, text=True, capture_output=True, check=False)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "FFmpeg command failed")
    return result.stdout


def describe(ffprobe, path):
    metadata = json.loads(run([
        ffprobe, "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=codec_name,width,height:format=duration,size",
        "-of", "json", str(path),
    ]))
    stream = metadata["streams"][0]
    return {
        "file": path.relative_to(ROOT).as_posix(),
        "codec": stream["codec_name"],
        "width": stream["width"],
        "height": stream["height"],
        "duration": round(float(metadata["format"]["duration"]), 3),
        "bytes": path.stat().st_size,
    }


def optimize(ffmpeg, ffprobe, filename, tracked_only=False):
    source = MEDIA / filename
    outputs = []
    stem = source.stem.lower()
    variants = [] if tracked_only else [
        (f"optimized/{stem}.mp4", DESKTOP_FILTER, "26", "1800k", "3600k"),
        (f"optimized/{stem}-mobile.mp4", MOBILE_FILTER, "28", "650k", "1300k"),
    ]
    if filename in MOBILE_CROPS:
        crop = f"{MOBILE_CROPS[filename]},{MOBILE_SCALE}"
        variants.append((f"mobile_cover_video/{stem}.mp4", crop, "28", "650k", "1300k"))

    for path, video_filter, quality, maxrate, bufsize in variants:
        destination = MEDIA / path
        destination.parent.mkdir(exist_ok=True)
        run([
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
            "-filter_threads", "1", "-i", str(source),
            "-map", "0:v:0", "-map_metadata", "-1", "-map_metadata:s", "-1",
            "-map_chapters", "-1", "-an", "-sn", "-dn", "-fflags", "+bitexact",
            "-flags:v", "+bitexact", "-bsf:v", "filter_units=remove_types=6",
            "-vf", f"{video_filter},fps=24,setsar=1",
            "-c:v", "libx264", "-preset", "medium", "-crf", quality,
            "-maxrate", maxrate, "-bufsize", bufsize,
            "-pix_fmt", "yuv420p", "-g", "48", "-threads", "2",
            "-movflags", "+faststart", str(destination),
        ])
        outputs.append(describe(ffprobe, destination))
    return {"source": describe(ffprobe, source), "outputs": outputs}


def poster(ffmpeg, suffix, video_filter, timestamp):
    destination = MEDIA / f"hero-poster{suffix}.webp"
    run([
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-filter_threads", "1", "-ss", str(timestamp), "-i", str(MEDIA / SOURCES[0]),
        "-frames:v", "1", "-vf", f"{video_filter},setsar=1",
        "-c:v", "libwebp", "-quality", "75", "-compression_level", "6",
        str(destination),
    ])
    return {"file": destination.relative_to(ROOT).as_posix(),
            "bytes": destination.stat().st_size}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tracked-only", action="store_true",
                        help="Only rebuild custom portrait videos and their poster")
    parser.add_argument("--ffmpeg", default=shutil.which("ffmpeg"),
                        help="Path to FFmpeg; ffprobe must be beside it or on PATH")
    parser.add_argument("--poster-time", type=float, default=2.5,
                        help="Seconds into the drone-flight clip for the posters")
    arguments = parser.parse_args()
    if not arguments.ffmpeg:
        parser.error("Install FFmpeg or specify --ffmpeg /path/to/ffmpeg")
    ffmpeg = str(Path(arguments.ffmpeg).resolve())
    sibling = Path(ffmpeg).with_name("ffprobe" + Path(ffmpeg).suffix)
    ffprobe = str(sibling) if sibling.is_file() else shutil.which("ffprobe")
    if not ffprobe:
        parser.error("ffprobe must be installed alongside FFmpeg or on PATH")

    sources = MOBILE_CROPS if arguments.tracked_only else SOURCES
    with ThreadPoolExecutor(max_workers=2) as pool:
        videos = list(pool.map(lambda name: optimize(ffmpeg, ffprobe, name, arguments.tracked_only), sources))
    posters = []
    if not arguments.tracked_only:
        posters.append(poster(ffmpeg, "", DESKTOP_FILTER, arguments.poster_time))
    # Trim after cropping so the pan uses the original frame timestamps.
    crop = f"{MOBILE_CROPS[SOURCES[0]]},trim=start={arguments.poster_time},{MOBILE_SCALE}"
    posters.append(poster(ffmpeg, "-mobile", crop, 0))
    print(json.dumps({"videos": videos, "posters": posters}, indent=2))


if __name__ == "__main__":
    main()
