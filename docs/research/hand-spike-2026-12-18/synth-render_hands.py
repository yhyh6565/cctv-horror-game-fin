# 합성 손 사진: ghost-hand.glb를 사람 피부색으로, 손 모양 4 x 각도 3 x 기울기 3 = 36장(640x480).
import bpy, math, sys
from mathutils import Vector, Quaternion, Matrix
glb, out = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH")
skin = bpy.data.materials.new("skin")
skin.use_nodes = True
bsdf = skin.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.78, 0.52, 0.40, 1)
bsdf.inputs["Roughness"].default_value = 0.5
for i in range(len(body.data.materials)):
    body.data.materials[i] = skin
FIST = (85, 100, 60)
TH = (30, 40, 50)
POSES = {
    "rock": {"index": FIST, "middle": FIST, "ring": FIST, "pinky": FIST, "thumb": TH},
    "paper": {f: (0, 0, 0) for f in ("index", "middle", "ring", "pinky", "thumb")},
    "scissors-im": {"index": (0, 0, 0), "middle": (0, 0, 0), "ring": FIST, "pinky": FIST, "thumb": TH},
    "scissors-ti": {"index": (0, 0, 0), "middle": FIST, "ring": FIST, "pinky": FIST, "thumb": (0, 0, 0)},
}
names = {b.name for b in arm.data.bones}
side = "r" if "r_wrist" in names else "l"
def pose(p):
    palm = Vector((0, -1, 0))
    for b in arm.pose.bones:
        b.rotation_mode = "QUATERNION"; b.rotation_quaternion = (1, 0, 0, 0)
    bpy.context.view_layer.update()
    for f, angs in p.items():
        for i, a in enumerate(angs):
            pb = arm.pose.bones[f"{side}_{f}{i + 1}"]
            mw = arm.matrix_world.to_3x3()
            d = (mw @ (pb.bone.children[0].head_local - pb.bone.head_local)).normalized()
            axis_w = d.cross(palm).normalized()
            axis_local = ((mw @ pb.bone.matrix_local.to_3x3()).inverted() @ axis_w).normalized()
            pb.rotation_quaternion = Quaternion(axis_local, math.radians(a))
    bpy.context.view_layer.update()
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.samples = 24; sc.cycles.device = "CPU"
sc.render.resolution_x, sc.render.resolution_y = 640, 480
sc.world = bpy.data.worlds.new("w"); sc.world.color = (0.35, 0.33, 0.30)
cd = bpy.data.cameras.new("cam"); cd.lens = 28; cd.clip_start = 0.01
cam = bpy.data.objects.new("cam", cd); sc.collection.objects.link(cam); sc.camera = cam
ld = bpy.data.lights.new("key", "AREA"); ld.energy = 30; ld.size = 1.0
lo = bpy.data.objects.new("key", ld); sc.collection.objects.link(lo)
# 손 중심(손목 위 9cm)
C = Vector((0, 0, 0.09))
VIEWS = {"palm": 0, "back": 180, "angled": 45}
for pn, p in POSES.items():
    pose(p)
    for vn, yaw in VIEWS.items():
        for roll in (-15, 0, 15):
            # 카메라: 손바닥(-Y) 쪽에서 yaw만큼 돌아 0.45m, 위 = 손가락(+Z)을 roll만큼 기울임
            y = math.radians(yaw)
            dirv = Vector((math.sin(y), -math.cos(y), 0.0))
            cam.location = C + dirv * 0.45
            up = Matrix.Rotation(math.radians(roll), 3, dirv) @ Vector((0, 0, 1))
            m = Matrix.Identity(3)
            zc = dirv  # 카메라 -Z가 손을 본다 → 카메라 Z = dirv
            xc = up.cross(zc).normalized(); yc = zc.cross(xc)
            m = Matrix((xc, yc, zc)).transposed()
            cam.rotation_euler = m.to_euler()
            lo.location = cam.location + Vector((0.2, 0, 0.3))
            lo.rotation_euler = (C - lo.location).to_track_quat("-Z", "Y").to_euler()
            sc.render.filepath = f"{out}/{pn}_{vn}_{roll}.png"
            bpy.ops.render.render(write_still=True)
print("DONE")
