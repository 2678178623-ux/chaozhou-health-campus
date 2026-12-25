"""Preserve the three additional campus references and make local WebP views."""

from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCES = [
    ("hill-path.jpg", "hill-path", "hill-path-real", "中央绿坡折线步道实景航拍"),
    ("campus-topdown.jpg", "campus-topdown", "campus-topdown", "校园垂直航拍"),
    ("plan.jpg", "plan", "plan-current", "校区总平面图"),
]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    entries = []
    for source_name, archive_name, media_name, caption in SOURCES:
        source = ROOT / "reference" / "incoming" / source_name
        preserved = ROOT / "reference" / f"latest-{archive_name}-original.jpg"
        if source.is_file():
            if preserved.exists() and sha256(preserved) != sha256(source):
                raise ValueError(f"Refusing to overwrite a different archived reference: {preserved}")
            if not preserved.exists():
                shutil.copyfile(source, preserved)
        elif not preserved.is_file():
            raise FileNotFoundError(f"Both source and archived reference are missing: {source}")

        output = ROOT / "public" / "media" / f"{media_name}.webp"
        with Image.open(preserved) as original:
            original_size = original.size
            image = ImageOps.exif_transpose(original).convert("RGB")
            if image.width > 1600:
                image = image.resize((1600, round(image.height * 1600 / image.width)), Image.Resampling.LANCZOS)
            image.save(output, "WEBP", quality=87, method=6)
            width, height = image.size

        entries.append({
            "source": source.relative_to(ROOT).as_posix(),
            "caption": caption,
            "preserved": preserved.relative_to(ROOT).as_posix(),
            "sha256": sha256(preserved),
            "bytes": preserved.stat().st_size,
            "width": original_size[0],
            "height": original_size[1],
            "derivative": {
                "output": output.relative_to(ROOT).as_posix(),
                "width": width,
                "height": height,
                "bytes": output.stat().st_size,
                "sha256": sha256(output),
                "transform": "EXIF orientation, RGB, maximum width 1600, no crop or enlargement",
            },
        })

    manifest = {
        "version": 1,
        "policy": "References are data only. Originals are copied byte-for-byte, never moved or modified.",
        "sources": entries,
        "planLegend": "Readable names and numbers match the previous plan. Number 36 remains partly covered; its full name is not inferred.",
    }
    manifest_path = ROOT / "reference" / "latest-reference-manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Preserved {len(entries)} original references and generated {len(entries)} WebP views.")


if __name__ == "__main__":
    main()
