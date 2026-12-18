"""귀신 손 GLB 만들기 — Meta MHR v1.2.2 lodN.fbx에서 오른손을 떼어 낸다 (YEO-2701).

실행 (Blender 5.2):
  /Applications/Blender.app/Contents/MacOS/Blender -b --python-exit-code 1 \
    --python tools/blender/ghost_hand.py -- --src <assets/lod0.fbx> --out public/models/ghost-hand.glb \
    [--render <dir>]

하는 일
1. 원본 sha256을 공식 매니페스트(mhr-assets-v1.json) 값과 대조한다. 다르면 멈춘다.
2. 모양 키(체형·표정)를 지워 기본 체형으로 둔다. 충돌용 빈 객체를 지운다.
3. 손목 관절에서 팔 쪽으로 WRIST_CUT_OFFSET_M 떨어진 평면으로 자르고, 잘린 면을 평평하게 막는다(절단면 재질 따로).
4. 손목+손가락 23뼈만 남기고, 손목 위쪽 가중치는 r_wrist로 합친다.
5. 손목을 원점에, 중지 방향을 +Z(glTF +Y), 손바닥을 -Y(glTF +Z, 보는 사람 쪽)로 돌려 놓는다.
6. 손끝 손등 쪽에 타원 손톱을 정점 색(COLOR_0)으로 굽는다.
7. 치수를 assert로 잰 뒤 GLB로 내보낸다. --render가 있으면 굽힘 비교 렌더를 만든다.

수정 표시: 이 스크립트의 결과물은 MHR 원본을 위 순서대로 바꾼 것이다(LICENSES.md 참고).
"""

import argparse
import hashlib
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

# --- 설정값 (조정은 여기서만) ---
MANIFEST_SHA256 = {
    # 출처: https://github.com/facebookresearch/MHR/releases/tag/v1.2.2 의 mhr-assets-v1.json
    "lod0.fbx": "f741aff3c3d00f45faececc17e9fb25ea13dd7fce32cb869326a78b48a2e9320",
    "lod1.fbx": "d66fbca815bcde6532f728f1f63071003c5d43ff44f56e263a0807baec1ae055",
}
SIDE = "r"  # 오른손 하나를 만들고 웹에서 좌우 반전해 쓴다 (PRD §11)
WRIST_CUT_OFFSET_M = 0.06  # 손목 관절에서 팔 쪽으로 자르는 거리(기준 그림의 손목 아래 토막 길이에 맞춤, YEO-2711)
KEEP_RADIUS_M = 0.30  # 자르기 전에 손목에서 이 거리 밖 정점은 버린다
NAIL_CENTER_BACK_M = 0.007  # 손톱 중심 = 손끝(_null 뼈 머리)에서 손가락 뿌리 쪽으로 이만큼
NAIL_HALF_LEN_M = 0.0065  # 손톱 반 길이
NAIL_HALF_WIDTH_M = 0.0052  # 손톱 반 너비
NAIL_EDGE_SOFT = 0.18  # 타원 테두리 부드러움(0~1)
NAIL_DORSAL_MIN = 0.55  # 손등 방향과 정점 법선의 내적이 이 값 이상이면 손톱 색을 다 칠한다

SKIN_RGB = (0.74, 0.75, 0.75)  # 핏기 없는 회백색
CUT_RGB = (0.66, 0.60, 0.60)  # 깨끗한 절단면 — 피부보다 한 톤 어둡고 매끈
NAIL_RGB = (0.50, 0.52, 0.57)  # 피부보다 어둡고 푸른 회색


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--src", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--render")
    return p.parse_args(argv)


def check_source(path: Path):
    h = hashlib.sha256(path.read_bytes()).hexdigest()
    want = MANIFEST_SHA256.get(path.name)
    assert want, f"알 수 없는 원본 파일 이름: {path.name}"
    assert h == want, f"sha256 불일치: {h} != {want}"
    print(f"SOURCE {path.name} sha256 {h} = manifest")
    return h


def hand_bone_names(arm):
    out = []

    def walk(b):
        out.append(b.name)
        for c in b.children:
            walk(c)

    walk(arm.data.bones[f"{SIDE}_wrist"])
    return out


def world_bone(arm, name, tail=False):
    b = arm.data.bones[name]
    return arm.matrix_world @ (b.tail_local if tail else b.head_local)


def canonical_matrix(arm):
    """손목→원점, 중지 방향→+Z, 손바닥→-Y 로 보내는 행렬(월드 기준)."""
    s = SIDE
    wrist = world_bone(arm, f"{s}_wrist")
    mid = world_bone(arm, f"{s}_middle1")
    idx = world_bone(arm, f"{s}_index1")
    pky = world_bone(arm, f"{s}_ring1")
    up = (mid - wrist).normalized()  # 손가락 방향
    across = (idx - pky).normalized()  # 새끼→검지
    # 오른손을 손바닥이 보는 사람(-Y) 쪽, 손가락 위(+Z)로 세우면 검지가 +X에 온다.
    # 손등 = 손가락 방향 x 검지 쪽. 손톱 검사(손등 쪽 면)가 이 방향을 다시 확인한다.
    back = up.cross(across).normalized()
    across = back.cross(up).normalized()
    # 열이 (x=across, y=back, z=up) 인 회전의 역 → 손등이 +Y, 손바닥이 -Y
    rot = Matrix((across, back, up)).to_4x4()  # 행 = 새 축
    return rot @ Matrix.Translation(-wrist)


def main():
    args = parse_args()
    src = Path(args.src)
    sha = check_source(src)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(src))
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body = next(o for o in bpy.data.objects if o.type == "MESH")
    body.shape_key_clear()

    keep = hand_bone_names(arm)
    assert len(keep) == 23, keep
    T = canonical_matrix(arm)

    # --- 메시: 월드로 굽고 정규 자세로 돌린다 ---
    mw = body.matrix_world.copy()
    body.parent = None
    body.matrix_world = Matrix.Identity(4)
    body.data.transform(T @ mw)

    # 팔 방향(손목 기준)으로 자를 평면
    lowarm = (T @ world_bone(arm, f"{SIDE}_lowarm"))
    wrist = Vector((0, 0, 0))
    forearm_dir = (wrist - lowarm).normalized()  # 팔→손
    cut_co = wrist - forearm_dir * WRIST_CUT_OFFSET_M

    me = body.data
    bm = bmesh.new()
    bm.from_mesh(me)
    far = [v for v in bm.verts if v.co.length > KEEP_RADIUS_M]
    bmesh.ops.delete(bm, geom=far, context="VERTS")
    res = bmesh.ops.bisect_plane(
        bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
        plane_co=cut_co, plane_no=forearm_dir, clear_inner=True,
    )
    # 손 말고 남은 조각(몸통·허벅지 등)이 있으면 손목과 이어진 덩어리만 남긴다
    bm.verts.ensure_lookup_table()
    seed = min(bm.verts, key=lambda v: (v.co - Vector((0, 0, 0.06))).length)
    seen, stack = {seed}, [seed]
    while stack:
        v = stack.pop()
        for e in v.link_edges:
            o = e.other_vert(v)
            if o not in seen:
                seen.add(o)
                stack.append(o)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in seen], context="VERTS")

    # 잘린 테두리를 막는다
    cut_edges = [e for e in bm.edges if e.is_boundary]
    assert cut_edges, "잘린 테두리가 없다"
    for v in {v for e in cut_edges for v in e.verts}:
        assert abs((v.co - cut_co).dot(forearm_dir)) < 1e-4, "테두리가 평면 위에 있지 않다"
    filled = bmesh.ops.holes_fill(bm, edges=cut_edges, sides=0)
    assert len(filled["faces"]) >= 1, "절단면을 막지 못했다"
    # 가운데 점 부채꼴로 나누고, 테두리를 갈라 절단면만 평평하게 음영을 준다
    poked = bmesh.ops.poke(bm, faces=filled["faces"])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.split_edges(bm, edges=cut_edges)
    for f in poked["faces"]:
        f.smooth = False
    bm.to_mesh(me)
    bm.free()

    # 재질 2개: 0 피부(정점 색 곱 = 손톱), 1 절단면
    def mat(name, rgb, rough, vcol=False):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (*rgb, 1)
        bsdf.inputs["Roughness"].default_value = rough
        if vcol:
            attr = nt.nodes.new("ShaderNodeVertexColor")
            attr.layer_name = "nail_mask"
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["A"].default_value = (*rgb, 1)
            nt.links.new(attr.outputs["Color"], mix.inputs["B"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        return m

    me.materials.clear()
    me.materials.append(mat("ghost_skin", SKIN_RGB, 0.62, vcol=True))
    me.materials.append(mat("ghost_cut", CUT_RGB, 0.35))

    # 절단면 면 표시
    for p in me.polygons:
        p.material_index = 0
        if abs((Vector(p.center) - cut_co).dot(forearm_dir)) < 1e-4 and abs(Vector(p.normal).dot(forearm_dir)) > 0.99:
            p.material_index = 1
    n_cap = sum(1 for p in me.polygons if p.material_index == 1)
    assert n_cap >= 1, "절단면 면이 없다"

    # --- 뼈대: 손 23뼈만 남기고 같은 변환 ---
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    aw = arm.matrix_world.copy()
    eb = arm.data.edit_bones
    for b in list(eb):
        if b.name not in keep:
            eb.remove(b)
    for b in eb:
        b.transform(T @ aw, scale=True, roll=True)
    eb[f"{SIDE}_wrist"].parent = None
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.matrix_world = Matrix.Identity(4)
    arm.name = "ghost_hand_rig"
    body.name = "ghost_hand"

    # --- 가중치: 손 밖 그룹은 r_wrist로 합친다 ---
    wrist_vg = body.vertex_groups[f"{SIDE}_wrist"]
    keep_set = set(keep)
    gi = {g.index: g.name for g in body.vertex_groups}
    for v in me.vertices:
        extra = sum(g.weight for g in v.groups if gi[g.group] not in keep_set)
        if extra > 0:
            wrist_vg.add([v.index], extra, "ADD")
    for g in list(body.vertex_groups):
        if g.name not in keep_set:
            body.vertex_groups.remove(g)
    # 정규화 + 가중치 0인 정점 없음
    gi = {g.index: g.name for g in body.vertex_groups}
    for v in me.vertices:
        s = sum(g.weight for g in v.groups)
        if s <= 1e-6:
            wrist_vg.add([v.index], 1.0, "REPLACE")
            continue
        for g in v.groups:
            g.weight /= s

    body.parent = arm
    for m in list(body.modifiers):
        body.modifiers.remove(m)
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = arm

    # --- 손톱: 정점 색(COLOR_0)으로 부드러운 타원 손톱을 굽는다 ---
    # 웹은 재질 색 x 정점 색으로 그린다. 피부 = 흰색(1), 손톱 = NAIL_RGB/SKIN_RGB 쪽으로 섞는다.
    nail_tint = [n / s_ for n, s_ in zip(NAIL_RGB, SKIN_RGB)]
    back = Vector((0, 1, 0))
    col = me.color_attributes.new("nail_mask", "FLOAT_COLOR", "POINT")
    mask = [0.0] * len(me.vertices)
    nail_count = {}
    for f in ("thumb", "index", "middle", "ring", "pinky"):
        h = Vector(arm.data.bones[f"{SIDE}_{f}_null"].head_local)
        d = (h - Vector(arm.data.bones[f"{SIDE}_{f}3"].head_local)).normalized()
        near = [v for v in me.vertices if (v.co - h).length < 0.012]
        # 손등 방향: 손끝 근처에서 손등을 향한 법선의 평균(엄지는 돌아가 있어 손가락마다 잰다)
        dn = sum((Vector(v.normal) for v in near if Vector(v.normal).dot(back) > 0.2), Vector())
        dorsal = (dn - d * dn.dot(d)).normalized()
        side = d.cross(dorsal)
        for v in me.vertices:
            r = v.co - h
            along = r.dot(d) + NAIL_CENTER_BACK_M
            up = r.dot(dorsal)
            if up <= 0 or abs(along) > NAIL_HALF_LEN_M * 1.3:
                continue
            e = math.hypot(along / NAIL_HALF_LEN_M, r.dot(side) / NAIL_HALF_WIDTH_M)
            m = min(1.0, max(0.0, (1.0 - e) / NAIL_EDGE_SOFT))  # 타원 테두리를 부드럽게
            m *= min(1.0, max(0.0, Vector(v.normal).dot(dorsal) / NAIL_DORSAL_MIN))
            if m > mask[v.index]:
                mask[v.index] = m
            if m > 0.5:
                nail_count[f] = nail_count.get(f, 0) + 1
    for i, m in enumerate(mask):
        col.data[i].color = (*(1 - m + m * t for t in nail_tint), 1.0)
    me.color_attributes.active_color = col
    print("NAILS", nail_count)
    assert len(nail_count) == 5 and min(nail_count.values()) >= 8, f"손톱 5개가 아니다: {nail_count}"

    # --- 치수 검사 ---
    co = [v.co for v in me.vertices]
    zs = [c.z for c in co]
    length = max(zs) - min(zs)
    widths = [c.x for c in co]
    width = max(widths) - min(widths)
    print(f"DIM verts={len(co)} faces={len(me.polygons)} length={length:.3f}m width={width:.3f}m cap_faces={n_cap}")
    assert 0.18 < length < 0.28, f"손 길이 이상: {length}"
    assert 0.07 < width < 0.17, f"손 너비 이상(엄지 벌림 포함): {width}"
    mid_tip = arm.data.bones[f"{SIDE}_middle_null"].head_local
    assert mid_tip.z > 0.12 and abs(mid_tip.x) < 0.04, f"중지가 +Z를 향하지 않는다: {mid_tip}"
    assert len(arm.data.bones) == 23

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(out), export_format="GLB", use_selection=True,
        export_skins=True, export_morph=False, export_animations=False,
        export_yup=True, export_apply=False, export_vertex_color="ACTIVE",
    )
    print(f"EXPORT {out} {out.stat().st_size} bytes from sha256 {sha}")

    if args.render:
        render_checks(arm, body, Path(args.render), src.stem)


# --- 굽힘 비교 렌더 ---
FLEX = {  # 손가락별 (마디1, 마디2, 마디3) 굽힘 각도(도)
    "open": {f: (0, 0, 0) for f in ("index", "middle", "ring", "pinky", "thumb")},
    "fist": {"index": (85, 100, 60), "middle": (85, 100, 60), "ring": (85, 100, 60), "pinky": (85, 100, 60), "thumb": (30, 40, 50)},
    "scissors": {"index": (0, 0, 0), "middle": (0, 0, 0), "ring": (85, 100, 60), "pinky": (85, 100, 60), "thumb": (30, 40, 50)},
}


def pose(arm, name):
    palm = Vector((0, -1, 0))  # 손바닥 쪽으로 굽힌다
    for b in arm.pose.bones:
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = (1, 0, 0, 0)
    for f, angs in FLEX[name].items():
        for i, a in enumerate(angs):
            bn = f"{SIDE}_{f}{i + 1}"
            pb = arm.pose.bones[bn]
            # 굽힘 축 = 마디 방향 x 손바닥 방향 (뼈 로컬로).
            # MHR FBX의 뼈 끝점은 다음 마디를 가리키지 않으므로 다음 마디 머리로 방향을 잰다.
            d = (pb.bone.children[0].head_local - pb.bone.head_local).normalized()
            axis_arm = d.cross(palm).normalized()
            axis_local = (pb.bone.matrix_local.to_3x3().inverted() @ axis_arm).normalized()
            pb.rotation_quaternion = Quaternion(axis_local, math.radians(a))
    bpy.context.view_layer.update()


def render_checks(arm, body, out_dir: Path, tag: str):
    out_dir.mkdir(parents=True, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 48
    sc.cycles.device = "CPU"
    sc.render.resolution_x = 900
    sc.render.resolution_y = 900
    sc.render.film_transparent = False
    world = bpy.data.worlds.new("w")
    sc.world = world
    world.color = (0.02, 0.02, 0.025)
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 70
    cam_data.clip_start = 0.005  # 기본 0.1m면 가까운 컷이 잘린다
    cam = bpy.data.objects.new("cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    # 손바닥 쪽(-Y)에서 조금 비스듬히
    cam.location = Vector((0.08, -0.42, 0.13))
    cam.rotation_euler = (Vector((0, 0, 0.1)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    for name, loc, energy in (("key", (0.3, -0.4, 0.5), 12), ("rim", (-0.3, 0.3, 0.3), 6)):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.size = 0.4
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0.1)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(lo)
    for name in FLEX:
        pose(arm, name)
        sc.render.filepath = str(out_dir / f"{tag}-{name}.png")
        bpy.ops.render.render(write_still=True)
        print("RENDER", sc.render.filepath)
    # 손등 쪽에서 본 주먹(손톱 확인)
    pose(arm, "fist")
    cam.location = Vector((0.05, 0.42, 0.16))
    cam.rotation_euler = (Vector((0, 0, 0.08)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = str(out_dir / f"{tag}-fist-back.png")
    bpy.ops.render.render(write_still=True)
    pose(arm, "open")
    sc.render.filepath = str(out_dir / f"{tag}-open-back.png")
    bpy.ops.render.render(write_still=True)
    # 가까이: 주먹 마디(찢어짐·각 확인), 같은 카메라로 LOD끼리 비교한다
    pose(arm, "fist")
    cam.location = Vector((0.03, -0.24, 0.14))
    cam.rotation_euler = (Vector((0, -0.01, 0.09)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = str(out_dir / f"{tag}-fist-close.png")
    bpy.ops.render.render(write_still=True)
    pose(arm, "scissors")
    cam.location = Vector((0.10, -0.22, 0.17))
    cam.rotation_euler = (Vector((0, 0, 0.13)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = str(out_dir / f"{tag}-scissors-close.png")
    bpy.ops.render.render(write_still=True)
    # 손등 손끝(손톱)
    pose(arm, "open")
    cam.location = Vector((0.02, 0.22, 0.20))
    cam.rotation_euler = (Vector((0, 0, 0.16)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = str(out_dir / f"{tag}-nails-close.png")
    bpy.ops.render.render(write_still=True)
    # 손목 절단면
    cam.location = Vector((0.06, -0.20, -0.20))
    cam.rotation_euler = (Vector((0, 0, 0.0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = str(out_dir / f"{tag}-cut.png")
    bpy.ops.render.render(write_still=True)


main()
