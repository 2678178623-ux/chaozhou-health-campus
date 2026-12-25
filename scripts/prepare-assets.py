"""Copy supplied references without altering them, then create web display assets.

Run from any directory: python scripts/prepare-assets.py
Requires Pillow. The existing archive is used if a temporary source disappeared.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageOps


VIDEO_NAMES = [
    "video-1.mp4",
    "video-2.mp4",
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--reference-dir", type=Path)
    parser.add_argument("--attachment-dir", type=Path)
    parser.add_argument("--video-dir", type=Path)
    args = parser.parse_args()
    workspace = args.workspace.resolve()
    args.reference_dir = (args.reference_dir or workspace / "reference" / "incoming" / "reference-collection").resolve()
    args.attachment_dir = (args.attachment_dir or workspace / "reference" / "incoming" / "attachments").resolve()
    args.video_dir = (args.video_dir or workspace / "reference" / "incoming" / "videos").resolve()
    archive_dir = workspace / "reference" / "originals"
    media_dir = workspace / "public" / "media"
    archive_dir.mkdir(parents=True, exist_ok=True)
    media_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = workspace / "reference" / "manifest.json"
    previous = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    previous_sources = {item["source"]: item for item in previous.get("sources", [])}
    sources: list[dict] = []
    derivatives: list[dict] = []
    by_label: dict[str, dict] = {}

    def preserve(source: Path, group: str, label: str) -> dict:
        source_key = source.as_posix()
        available = source
        if not source.exists():
            old = previous_sources.get(source_key) or next((
                item for item in previous_sources.values()
                if item.get("group") == group and item.get("label") == label
            ), None)
            if old is None:
                raise FileNotFoundError(f"No source or archived copy: {source}")
            available = workspace / old["preserved"]
        content = available.read_bytes()
        digest = hashlib.sha256(content).hexdigest()
        destination = archive_dir / f"{digest}{source.suffix.lower()}"
        if destination.exists():
            if hashlib.sha256(destination.read_bytes()).hexdigest() != digest:
                raise ValueError(f"Archived file hash mismatch: {destination}")
        else:
            shutil.copy2(available, destination)
        kind = "video" if source.suffix.lower() == ".mp4" else "image" if source.suffix.lower() in {".jpg", ".jpeg", ".png"} else "document"
        record = {
            "source": source_key, "label": label, "group": group, "kind": kind,
            "preserved": destination.relative_to(workspace).as_posix(),
            "sha256": digest, "bytes": len(content),
        }
        if kind == "image":
            with Image.open(destination) as image:
                record["width"], record["height"] = image.size
        sources.append(record)
        by_label[label] = record
        return record

    if args.reference_dir.exists():
        reference_paths = sorted(path for path in args.reference_dir.rglob("*") if path.is_file())
    else:
        reference_paths = [Path(item["source"]) for item in previous_sources.values() if item.get("group") == "reference-collection"]
    if not reference_paths:
        raise FileNotFoundError("The reference collection and its archive are missing")
    for source in reference_paths:
        preserve(source, "reference-collection", source.relative_to(args.reference_dir).as_posix())
    attachment_names = [f"attachment-{index:02d}.jpg" for index in range(1, 9)]
    for index, filename in enumerate(attachment_names, start=1):
        preserve(args.attachment_dir / filename, "attachment", f"attachment-{index}")
    for index, filename in enumerate(VIDEO_NAMES, start=1):
        preserve(args.video_dir / filename, "video", f"video-{index}")

    def display(label: str, name: str, role: str = "photo") -> None:
        source = by_label[label]
        destination = media_dir / f"{name}.webp"
        with Image.open(workspace / source["preserved"]) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")
            if image.width > 1400:
                image = image.resize((1400, round(image.height * 1400 / image.width)), Image.Resampling.LANCZOS)
            image.save(destination, "WEBP", quality=84, method=6)
            width, height = image.size
        derivatives.append({
            "output": destination.relative_to(workspace).as_posix(), "sourceLabel": label,
            "sourceSha256": source["sha256"], "role": role, "width": width, "height": height,
            "bytes": destination.stat().st_size,
            "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
        })

    for label, name in [
        ("attachment-1", "aerial"), ("attachment-8", "aerial-detail"),
        ("attachment-2", "campus-notes"), ("attachment-4", "campus-overview"),
        ("attachment-6", "campus-wide"),
        ("01-校门与入口/03-校门口实景-校名石与培训中心.jpg", "gate"),
        ("02-图书馆/04-图书馆主立面.jpg", "library"),
        ("03-教学楼/05-教学楼组团.jpg", "teaching"),
        ("03-教学楼/06-教学楼内院与外挂楼梯.jpg", "teaching-courtyard"),
        ("04-实训楼/07-实训楼.jpg", "training"),
        ("05-宿舍/08-学生宿舍4栋.jpg", "dormitory"),
        ("05-宿舍/09-宿舍组团与水渠.jpg", "dormitory-landscape"),
        ("06-食堂/13-食堂内景.jpg", "canteen"),
        ("07-运动场与球场/10-运动场鸟瞰.jpg", "stadium"),
        ("07-运动场与球场/11-看台正视.jpg", "grandstand"),
        ("07-运动场与球场/12-网球场.jpg", "courts"),
        ("00-总平面与布局/01-总平面鸟瞰.jpg", "plan-reference"),
    ]:
        display(label, name)
    # Former spherical photographs remain archived as attachment-3/5 only.
    manifest = {
        "version": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
        "policy": "Originals are copied byte-for-byte, never moved or modified. Identical SHA-256 content shares one archived file.",
        "sources": sources, "derivatives": derivatives,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Preserved {len(sources)} sources in {len({source['sha256'] for source in sources})} unique files; created {len(derivatives)} WebP assets.")


if __name__ == "__main__":
    main()
