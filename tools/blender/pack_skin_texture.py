"""귀신 손 피부 결 텍스처 만들기 — TextureCan Skin 0001(CC0)의 높이·거칠기·AO를 한 장으로 묶는다 (YEO-2711).

실행 (Blender 5.2, 내장 numpy를 쓴다):
  /Applications/Blender.app/Contents/MacOS/Blender -b --python-exit-code 1 \
    --python tools/blender/pack_skin_texture.py -- --src <skin_0001_2k.zip을 푼 폴더> \
    --out public/textures/ghost-skin-detail.png

원본: https://texturecan.com/details/574/ 의 "2K Maps"(skin_0001_2k_WJhhCE.zip). 라이선스는 LICENSES.md.

결과 PNG(1024², 8비트, 색 공간 없음 = 데이터):
  R = 높이  — 원본 16비트 높이의 0.5~99.5 백분위를 0~1로 늘린다(원본은 8비트로 125~130뿐이라 그대로면 계단이 진다)
  G = 거칠기 — 같은 방식으로 0~1로 늘린다. 셰이더가 피부 거칠기 둘레로 얼마나 흔들지 정한다
  B = AO    — 원본 그대로(주름 골의 어둠)
타일이 이어지도록 원본 2048²을 정확히 절반으로 줄인다(2×2 평균).
"""

import argparse
import sys
from pathlib import Path

import bpy
import numpy as np

SIZE = 1024
PCT = (0.5, 99.5)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--src", required=True)
    p.add_argument("--out", required=True)
    return p.parse_args(argv)


def load_gray(path: Path) -> np.ndarray:
    img = bpy.data.images.load(str(path))
    img.colorspace_settings.name = "Non-Color"  # 데이터: 감마를 풀지 않는다
    w, h = img.size
    assert (w, h) == (2 * SIZE, 2 * SIZE), f"{path.name} 크기 {w}x{h}"
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    g = px.reshape(h, w, 4)[:, :, 0]
    return g.reshape(SIZE, 2, SIZE, 2).mean(axis=(1, 3))  # 2×2 평균: 타일 이음매가 그대로 이어진다


def stretch(a: np.ndarray, name: str) -> np.ndarray:
    lo, hi = np.percentile(a, PCT)
    assert hi > lo, f"{name}: 값이 한 가지뿐이다"
    print(f"RANGE {name} p{PCT[0]}={lo:.5f} p{PCT[1]}={hi:.5f}")
    return np.clip((a - lo) / (hi - lo), 0.0, 1.0)


def main():
    args = parse_args()
    src = Path(args.src)
    height = stretch(load_gray(src / "skin_0001_height_2k.png"), "height")
    rough = stretch(load_gray(src / "skin_0001_roughness_2k.jpg"), "roughness")
    ao = load_gray(src / "skin_0001_ao_2k.jpg")

    out = bpy.data.images.new("ghost_skin_detail", SIZE, SIZE, alpha=False, float_buffer=False)
    out.colorspace_settings.name = "Non-Color"  # 색 공간을 먼저 정하고 픽셀을 넣는다(3d-scene 규칙 9)
    rgba = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2] = height, rough, ao
    out.pixels.foreach_set(rgba.ravel())
    path = Path(args.out)
    path.parent.mkdir(parents=True, exist_ok=True)
    out.filepath_raw = str(path)
    out.file_format = "PNG"
    out.save()

    # 저장본을 다시 읽어 한 색만(최솟값=최댓값)이 아닌지 채널마다 확인한다
    back = bpy.data.images.load(str(path))
    back.colorspace_settings.name = "Non-Color"
    px = np.empty(SIZE * SIZE * 4, dtype=np.float32)
    back.pixels.foreach_get(px)
    px = px.reshape(SIZE, SIZE, 4)
    for i, name in enumerate(("height", "roughness", "ao")):
        lo, hi = float(px[:, :, i].min()), float(px[:, :, i].max())
        print(f"SAVED {name} min={lo:.3f} max={hi:.3f}")
        assert hi - lo > 0.2, f"{name} 채널이 거의 한 색이다"
    print(f"EXPORT {path} {path.stat().st_size} bytes")


main()
