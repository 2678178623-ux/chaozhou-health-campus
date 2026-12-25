"""Preserve supplemental drone videos and extract reproducible reference sheets.

Run: python scripts/prepare-aerials.py
Requires Pillow and imageio-ffmpeg. Original videos remain untouched. A rerun
uses verified archived copies if the browser's temporary downloads disappear.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont, ImageOps


DIRECTORY_IDS = [
    "797b4c56-a56f-4d21-8860-4564eb247ff8",
    "0bdaec4b-6c21-45c8-bd8d-0ccfbcd5f267",
    "40c22ace-bf7a-4961-999f-755e9423d22e",
    "f44374f1-c874-425f-91fa-219da9241cc1",
    "57db7b21-84a2-4e80-848a-d0c37a6c0146",
    "48130617-97be-4496-af5b-3047aa6d82be",
    "5958f782-478b-434c-b5dc-78042de7cead",
    "e6a32409-c034-48a8-99da-9bc540d6960d",
    "3f0920ac-8daa-40be-8135-378d49ee9a12",
    "3075ce34-4ddc-4a44-836e-3719ec965575",
    "1d90a876-3cbc-4734-b25c-cc9e9963a866",
    "a1473d4b-9e11-4708-abcf-2b696bccc2f6",
    "562769a7-4079-4939-a1db-0f67b51b0ff5",
    "71c92cd5-4ab5-4bcd-9e4c-8f29d3ec6b5a",
    "8514baa0-3f89-4d1c-9c79-087335b6f42e",
    "b4c29894-597f-4e67-a746-08e9f85871d0",
    "eada2e7c-7548-4a52-850a-3be547e5a10a",
    "9e1a6fda-15ac-4cf3-8276-58f0fe6f61d6",
    "3267ab17-bcd5-455b-961c-84c332f0129e",
    "abb96ba4-f270-4b0c-8d54-c1127881c178",
]
FRACTIONS = (0.05, 0.25, 0.5, 0.75, 0.95)
WEB_IMAGES = (
    ("aerial-13", 0.5, "training-5-aerial.webp", "实训楼⑤，依据画面可读建筑标识"),
    ("aerial-08", 0.5, "library-aerial.webp", "图书馆弧形主立面"),
    ("aerial-09", 0.75, "stadium-aerial.webp", "田径场、看台与看台背后露天泳池"),
    ("aerial-07", 0.5, "gate-aerial.webp", "实景入口校名石与闸机"),
)


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def probe(ffmpeg: str, video: Path) -> dict:
    result = subprocess.run([ffmpeg, "-hide_banner", "-i", str(video)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    duration = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", result.stderr)
    stream = next((line for line in result.stderr.splitlines() if "Video:" in line), "")
    size = re.search(r"\b(\d{2,5})x(\d{2,5})\b", stream)
    fps = re.search(r"([\d.]+) fps", stream)
    if not duration or not size:
        raise ValueError(f"Could not read video metadata: {video}\n{result.stderr}")
    packet_scan = subprocess.run([
        ffmpeg, "-v", "error", "-nostats", "-progress", "pipe:1", "-i", str(video),
        "-map", "0:v:0", "-c:v", "copy", "-f", "null", "-",
    ], capture_output=True, text=True, encoding="utf-8", errors="replace", check=True)
    packet_times = re.findall(r"out_time_us=(\d+)", packet_scan.stdout)
    container_duration = round(int(duration[1]) * 3600 + int(duration[2]) * 60 + float(duration[3]), 3)
    return {
        "durationSeconds": round(int(packet_times[-1]) / 1_000_000, 3) if packet_times else container_duration,
        "containerDurationSeconds": container_duration,
        "width": int(size[1]), "height": int(size[2]),
        "framesPerSecond": float(fps[1]) if fps else None,
        "videoStream": stream.strip(),
    }


def font(size: int):
    path = Path("C:/Windows/Fonts/arial.ttf")
    return ImageFont.truetype(str(path), size) if path.exists() else ImageFont.load_default()


def sheet(rows: list[tuple[str, list[Path]]], destination: Path, width: int = 480) -> None:
    columns = max(len(paths) for _, paths in rows)
    height, pad, caption = round(width * 9 / 16), 12, 44
    canvas = Image.new("RGB", (columns * (width + pad) + pad, len(rows) * (height + caption + pad) + pad), "#eeeeea")
    draw = ImageDraw.Draw(canvas)
    for row_index, (label, paths) in enumerate(rows):
        y = pad + row_index * (height + caption + pad)
        draw.text((pad, y), label, font=font(18), fill="#202c2d")
        for col, path in enumerate(paths):
            with Image.open(path) as original:
                tile = ImageOps.pad(original.convert("RGB"), (width, height), color="#101a20")
            canvas.paste(tile, (pad + col * (width + pad), y + caption))
    canvas.save(destination, quality=91, subsampling=0)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--download-root", type=Path, default=Path.home() / "Downloads")
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--refresh-frames", action="store_true", help="Re-extract existing frames as well as missing ones")
    args = parser.parse_args()
    workspace = args.workspace.resolve()
    root = workspace / "reference" / "aerials"
    originals, frames, sheets = (root / name for name in ("originals", "frames", "sheets"))
    for directory in (originals, frames, sheets):
        directory.mkdir(parents=True, exist_ok=True)
    manifest_path = workspace / "reference" / "supplemental-manifest.json"
    if args.verify_only and not manifest_path.is_file():
        raise FileNotFoundError(f"No supplemental manifest to verify: {manifest_path}")
    previous = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    if args.verify_only:
        if not previous.get("videos"):
            raise ValueError(f"Supplemental manifest has no archived videos: {manifest_path}")
        for item in previous.get("videos", []):
            path = workspace / item["preserved"]
            if path.stat().st_size != item["bytes"] or digest(path) != item["sha256"]:
                raise ValueError(f"Archive verification failed: {path}")
            for frame in item["frames"]:
                path = workspace / frame["path"]
                if digest(path) != frame["sha256"]:
                    raise ValueError(f"Frame verification failed: {path}")
        for item in previous.get("derivatives", []):
            path = workspace / item["output"]
            if digest(path) != item["sha256"]:
                raise ValueError(f"Derivative verification failed: {path}")
            with Image.open(path) as photo:
                if photo.size != (item["width"], item["height"]):
                    raise ValueError(f"Derivative size mismatch: {path}")
        print(f"Verified {len(previous.get('videos', []))} archived videos, all extracted frame hashes, and {len(previous.get('derivatives', []))} web derivatives.", flush=True)
        return
    old_by_directory = {}
    for item in previous.get("videos", []):
        old_by_directory.setdefault(item["directoryId"], []).append(item)
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    videos, directories = [], []
    for directory_id in DIRECTORY_IDS:
        directory = args.download_root / directory_id
        available = sorted(directory.rglob("*.mp4")) if directory.exists() else []
        status = "available" if available else "empty" if directory.exists() else "missing"
        directory_record = {"id": directory_id, "source": directory.as_posix(), "status": status, "videoCount": len(available)}
        if not available and directory_id in old_by_directory:
            available = [workspace / item["preserved"] for item in old_by_directory[directory_id]]
            directory_record["usingArchivedCopy"] = True
        directories.append(directory_record)
        for source in available:
            old = next((item for item in old_by_directory.get(directory_id, []) if (
                item["preserved"] == source.relative_to(workspace).as_posix()
                if source.is_relative_to(workspace) else item["source"] == source.as_posix()
            )), None)
            if directory_record.get("usingArchivedCopy"):
                if old is None or source.stat().st_size != old["bytes"] or digest(source) != old["sha256"]:
                    raise ValueError(f"Archive verification failed: {source}")
            checksum = digest(source)
            preserved = originals / f"{checksum}.mp4"
            if not preserved.exists():
                shutil.copy2(source, preserved)
            if digest(preserved) != checksum:
                raise ValueError(f"Archive hash mismatch: {preserved}")
            index = len(videos) + 1
            name = old["originalFilename"] if old else source.name
            record = {
                "id": f"aerial-{index:02d}", "directoryId": directory_id,
                "source": old["source"] if old else source.as_posix(),
                "originalFilename": name,
                "preserved": preserved.relative_to(workspace).as_posix(),
                "sha256": checksum, "bytes": preserved.stat().st_size,
                **probe(ffmpeg, preserved), "frames": [],
            }
            for fraction in FRACTIONS:
                seconds = round(min(record["durationSeconds"] * fraction, max(0, record["durationSeconds"] - 1.1 / (record["framesPerSecond"] or 30))), 3)
                destination = frames / f"aerial-{index:02d}-{int(fraction * 100):02d}.jpg"
                old_frame = next((frame for frame in (old or {}).get("frames", []) if frame["fraction"] == fraction), None)
                if args.refresh_frames or old is None or old["sha256"] != checksum or not destination.exists() or old_frame is None or old_frame["timeSeconds"] != seconds or old_frame["sha256"] != digest(destination):
                    subprocess.run([
                        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
                        "-ss", str(seconds), "-i", str(preserved), "-frames:v", "1",
                        "-vf", "scale='min(1600,iw)':-2", "-pix_fmt", "yuvj420p", "-q:v", "2", str(destination),
                    ], check=True, capture_output=True)
                record["frames"].append({"fraction": fraction, "timeSeconds": seconds, "path": destination.relative_to(workspace).as_posix(), "sha256": digest(destination)})
            contact_sheet = sheets / f"aerial-{index:02d}.jpg"
            sheet([(f"{record['id']} | {name} | {record['durationSeconds']}s", [workspace / f["path"] for f in record["frames"]])], contact_sheet)
            record["contactSheet"] = contact_sheet.relative_to(workspace).as_posix()
            videos.append(record)
            print(f"Prepared {record['id']}: {name} ({record['durationSeconds']}s)", flush=True)
    overviews = []
    for start in range(0, len(videos), 7):
        destination = sheets / f"overview-{start // 7 + 1:02d}.jpg"
        rows = [(f"{item['id']} | {item['originalFilename']} | {item['durationSeconds']}s", [workspace / item["frames"][i]["path"] for i in (0, 2, 4)]) for item in videos[start:start + 7]]
        sheet(rows, destination, width=480)
        overviews.append(destination.relative_to(workspace).as_posix())
    media_dir = workspace / "public" / "media"
    media_dir.mkdir(parents=True, exist_ok=True)
    derivatives = []
    for video_id, fraction, filename, description in WEB_IMAGES:
        video = next(item for item in videos if item["id"] == video_id)
        frame = next(item for item in video["frames"] if item["fraction"] == fraction)
        destination = media_dir / filename
        with Image.open(workspace / frame["path"]) as original:
            photo = original.convert("RGB")
            if photo.width > 1400:
                photo = photo.resize((1400, round(photo.height * 1400 / photo.width)), Image.Resampling.LANCZOS)
            photo.save(destination, "WEBP", quality=85, method=6)
            width, height = photo.size
        derivatives.append({
            "output": destination.relative_to(workspace).as_posix(),
            "sourceVideoId": video_id, "sourceVideoSha256": video["sha256"],
            "sourceFrame": frame["path"], "sourceFrameSha256": frame["sha256"],
            "timeSeconds": frame["timeSeconds"], "description": description,
            "sha256": digest(destination), "width": width, "height": height,
            "bytes": destination.stat().st_size,
        })
    manifest = {
        "schemaVersion": 1, "preparedAt": datetime.now(timezone.utc).isoformat(),
        "purpose": "Supplemental drone footage for the approved campus visual reconstruction; not a survey dataset.",
        "sourceDirectoryCount": len(directories), "availableVideoCount": len(videos),
        "uniqueVideoCount": len({item['sha256'] for item in videos}),
        "totalVideoBytes": sum(item["bytes"] for item in videos),
        "directories": directories, "videos": videos, "overviewSheets": overviews,
        "derivatives": derivatives,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"manifest": str(manifest_path), "videoCount": len(videos), "totalSeconds": sum(v["durationSeconds"] for v in videos), "overviewSheets": overviews}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
