"""
Genera los 6 trineos de Turbo Rally a partir del kart ya diseñado (generate_karts.py)
y los exporta a mobile/assets/models/sled_<piloto>.glb.

Qué se conserva del kart: chasis bajo, morro, parachoques, escapes y piloto con casco.
Qué cambia: las ruedas pasan a ser patines de caramelo, la carrocería es una cáscara
redondeada tipo bobsleigh y la decoración es navideña (regalos, corona, luces,
nariz roja y un gorro distinto por piloto).

Uso (desde mobile/):
    blender --background --python blender/generate_sleds.py
    # con --preview guarda además una imagen de los 6 en blender/preview.png

El trineo mira hacia -Y en Blender, que en glTF es +Z (el "adelante" del juego).
"""

import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from generate_karts import box, finish, material, reset_scene  # noqa: E402  (piezas del kart original)

OUT_DIR = os.path.normpath(os.path.join(HERE, "..", "assets", "models"))

# Mismos ids que lib/domain/catalog.dart:  color principal, color secundario, accesorio
DRIVERS = {
    "nova": ((1.00, 0.20, 0.02), (0.02, 0.05, 0.20), "antlers"),
    "brix": ((0.62, 0.01, 0.02), (0.95, 0.92, 0.85), "santa"),
    "tico": ((0.01, 0.28, 0.85), (0.90, 0.95, 1.00), "tophat"),
    "mara": ((0.02, 0.36, 0.07), (1.00, 0.60, 0.02), "elf"),
    "pola": ((0.28, 0.05, 0.62), (0.35, 0.95, 0.75), "star"),
    "kilo": ((1.00, 0.50, 0.00), (0.02, 0.02, 0.03), "beanie"),
}


def loft(name, sections, mat, sides=16):
    """Cáscara cerrada que une secciones (y, medio_ancho, z_abajo, z_arriba)."""
    verts, faces = [], []
    for y, hw, z0, z1 in sections:
        cz, hz = (z0 + z1) / 2, (z1 - z0) / 2
        for i in range(sides):
            a = 2 * math.pi * i / sides
            c, s = math.cos(a), math.sin(a)
            # superelipse: un rectángulo de esquinas redondeadas
            x = math.copysign(abs(c) ** 0.55, c) * hw
            z = math.copysign(abs(s) ** 0.55, s) * hz
            verts.append((x, y, cz + z))
    for k in range(len(sections) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple(range((len(sections) - 1) * sides, len(sections) * sides)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    activate(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    return finish(obj, name, mat, smooth=True)


def glow(name, rgb, strength=0.6):
    """Material luminoso para luces y nariz."""
    mat = material(name, rgb, roughness=0.3)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def candy(name, points, radius, mats, sides=8, step=0.07):
    """Tubo de bastón de caramelo: franjas en espiral de dos materiales."""
    pts = [Vector(p) for p in points]
    ext = [pts[0] * 2 - pts[1], *pts, pts[-1] * 2 - pts[-2]]
    path = []
    for i in range(1, len(ext) - 2):
        a, b, c, d = ext[i - 1:i + 3]
        n = max(2, round((c - b).length / step))
        for k in range(n):
            t = k / n
            path.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    path.append(pts[-1])
    verts, faces, idx = [], [], []
    side = Vector((1, 0, 0))
    for i, p in enumerate(path):
        tan = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = (side - tan * side.dot(tan)).normalized()  # marco sin torsión
        up = tan.cross(side)
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            verts.append(p + (side * math.cos(ang) + up * math.sin(ang)) * radius)
    for i in range(len(path) - 1):
        for k in range(sides):
            j = (k + 1) % sides
            faces.append((i * sides + k, i * sides + j, (i + 1) * sides + j, (i + 1) * sides + k))
            idx.append(int(i / 2 + 2 * k / sides) % 2)
    last = (len(path) - 1) * sides
    faces += [tuple(reversed(range(sides))), tuple(range(last, last + sides))]
    idx += [0, 0]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for m in mats:
        mesh.materials.append(m)
    mesh.polygons.foreach_set("material_index", idx)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def ring(name, major, minor, location, mat, rotation=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=20, minor_segments=6,
                                     location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.scale = scale
    return finish(obj, name, mat, smooth=True)


def bow(name, location, size, mat):
    x, y, z = location
    return [ball(f"{name}{s}", size, (x + s * size * .95, y, z), mat, (1, .5, .65)) for s in (-1, 1)] \
        + [ball(name, size * .42, location, mat)]


def gift(name, size, location, paper, ribbon):
    w, d, h = size
    x, y, z = location
    return [box(name, size, location, paper), box(name + "_x", (w + .015, d * .18, h + .015), location, ribbon),
            box(name + "_y", (w * .18, d + .015, h + .015), location, ribbon),
            *bow(name + "_bow", (x, y, z + h / 2 + .04), .075, ribbon)]


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def tube(name, points, radius, mat):
    """Tubo suave que pasa por los puntos: patines, brazos y barras."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 1 if radius > .02 else 0
    curve.resolution_u = 4 if radius > .02 else 1
    curve.use_fill_caps = True
    sp = curve.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for bp, co in zip(sp.bezier_points, points):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    activate(obj)
    bpy.ops.object.convert(target="MESH")
    return finish(bpy.context.active_object, name, mat, smooth=True)


def ball(name, radius, location, mat, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=20 if radius > .15 else 10 if radius > .05 else 6, ring_count=12 if radius > .15 else 6 if radius > .05 else 4,
        radius=radius, location=location)
    obj = bpy.context.active_object
    obj.scale = scale
    return finish(obj, name, mat, smooth=True)


def cone(name, r, depth, location, mat, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=r, depth=depth, location=location, rotation=rotation)
    return finish(bpy.context.active_object, name, mat)


def join(parts, name, origin):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    bpy.context.scene.cursor.location = origin
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return obj


def cloth_hat(mat, trim, bend=1.0):
    """Gorro de tela con la punta caída hacia atrás, ribete y pompón."""
    path = [((0, .38, 1.68), .27), ((0, .43, 1.84), .21), ((0, .54, 1.97), .14), ((0, .70, 2.0), .085),
            ((0, .84, 1.92 - .04 * bend), .04)]
    verts, faces, n = [], [], 16
    for i, (c, r) in enumerate(path):
        a, b = Vector(path[max(i - 1, 0)][0]), Vector(path[min(i + 1, len(path) - 1)][0])
        up = (b - a).normalized().cross(Vector((1, 0, 0)))
        for k in range(n):
            t = 2 * math.pi * k / n
            verts.append(Vector(c) + Vector((1, 0, 0)) * math.cos(t) * r + up * math.sin(t) * r)
    for i in range(len(path) - 1):
        for k in range(n):
            j = (k + 1) % n
            faces.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    mesh = bpy.data.meshes.new("hat")
    mesh.from_pydata(verts, [], faces)
    hat = bpy.data.objects.new("hat", mesh)
    bpy.context.scene.collection.objects.link(hat)
    activate(hat)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    finish(hat, "hat", mat, smooth=True)
    return [hat, ring("hat_trim", .265, .07, (0, .385, 1.68), trim, (-.2, 0, 0)),
            ball("hat_pompom", .1, (0, .88, 1.86), trim)]


def accessory(kind, m):
    """Gorro que hace reconocible a cada piloto, también visto de espaldas."""
    if kind == "santa":
        return cloth_hat(m["red"], m["white"])
    if kind == "elf":
        ears = [cone(f"elf_ear{s}", .09, .3, (s * .37, .36, 1.6), m["skin"], (0, s * 1.15, 0)) for s in (-1, 1)]
        return cloth_hat(m["body"], m["accent"], 3) + ears
    if kind == "antlers":
        out = []
        for s in (-1, 1):
            out += [tube("antler", [(s * .13, .38, 1.78), (s * .24, .40, 1.95), (s * .30, .42, 2.18)], .035, m["wood"]),
                    tube("tine", [(s * .23, .40, 1.93), (s * .38, .38, 2.0), (s * .43, .37, 2.12)], .03, m["wood"])]
        return out + [ring("band", .29, .035, (0, .37, 1.62), m["red"], (-.25, 0, 0))]
    if kind == "tophat":
        out = []
        for name, r, d, z, mat in (("brim", .34, .04, 1.77, "dark"), ("crown", .22, .32, 1.94, "dark"), ("band", .228, .08, 1.84, "red")):
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=d, location=(0, .38, z))
            out.append(finish(bpy.context.active_object, name, m[mat]))
        return out
    if kind == "star":
        verts, faces = [(0, .33, 2.03), (0, .45, 2.03)], []
        for i in range(10):
            r, t = (.24 if i % 2 == 0 else .1), math.pi / 2 + i * math.pi / 5
            verts.append((math.cos(t) * r, .39, 2.03 + math.sin(t) * r))
        for i in range(10):
            j = (i + 1) % 10
            faces += [(0, 2 + i, 2 + j), (1, 2 + j, 2 + i)]
        mesh = bpy.data.meshes.new("star")
        mesh.from_pydata(verts, [], faces)
        obj = bpy.data.objects.new("star", mesh)
        bpy.context.scene.collection.objects.link(obj)
        activate(obj)
        return [finish(obj, "star", m["gold"]), ring("halo", .27, .04, (0, .37, 1.66), m["accent"], (-.2, 0, 0))]
    return [ball("beanie", .315, (0, .39, 1.6), m["red"], (1, 1, .85)), ring("cuff", .3, .055, (0, .38, 1.62), m["white"], (-.2, 0, 0)),
            ball("pompom", .12, (0, .42, 1.93), m["white"])]


def build_sled(driver_id, rgb, accent_rgb, kind):
    """Crea `sled_body` y `pilot` (separados para inclinar al piloto en el juego)."""
    m = {
        "body": material("body", rgb, metallic=0.15, roughness=0.3),
        "accent": material("accent", accent_rgb, roughness=0.45),
        "dark": material("dark", (0.02, 0.02, 0.03), roughness=0.7),
        "metal": material("metal", (0.75, 0.78, 0.82), metallic=0.9, roughness=0.25),
        "visor": material("visor", (0.02, 0.05, 0.09), metallic=0.7, roughness=0.08),
        "red": material("xmas_red", (0.70, 0.01, 0.02), roughness=0.5),
        "white": material("xmas_white", (0.95, 0.95, 0.93), roughness=0.8),
        "green": material("xmas_green", (0.02, 0.22, 0.05), roughness=0.7),
        "wood": material("wood", (0.25, 0.10, 0.03), roughness=0.8),
        "skin": material("skin", (0.85, 0.50, 0.32), roughness=0.6),
        "gold": glow("gold", (1.0, 0.62, 0.05), 0.6),
    }
    lights = [glow("light_red", (1, .03, .02)), glow("light_gold", (1, .6, .05)),
              glow("light_green", (.05, .9, .1)), glow("light_blue", (.05, .3, 1))]
    body, accent, dark, metal = m["body"], m["accent"], m["dark"], m["metal"]
    stripes = [m["red"], m["white"]]

    sled = [
        loft("shell", [(-1.38, .12, .42, .54), (-1.2, .30, .32, .64), (-.8, .43, .28, .76), (-.3, .50, .27, .84),
                       (.4, .52, .28, .86), (.95, .50, .29, .84), (1.3, .42, .34, .78)], body),
        loft("stripe", [(-1.24, .09, .50, .67), (-.8, .12, .6, .79), (-.32, .14, .7, .87)], accent, 8),
        loft("cockpit", [(-.28, .30, .7, .88), (.1, .37, .7, .9), (.62, .36, .7, .9)], dark, 12),
        box("seat", (.6, .1, .45), (0, .72, 1.0), dark),
        ball("nose", .13, (0, -1.44, .52), glow("nose", (1, .02, .02), 0.5)),
        tube("bumper", [(-.5, -1.0, .36), (-.3, -1.42, .34), (.3, -1.42, .34), (.5, -1.0, .36)], .045, metal),
        tube("exhaust_l", [(-.3, 1.0, .42), (-.3, 1.3, .42), (-.3, 1.44, .48)], .07, metal),
        tube("exhaust_r", [(.3, 1.0, .42), (.3, 1.3, .42), (.3, 1.44, .48)], .07, metal),
        # Corona navideña en la parte trasera (es lo que ve la cámara del juego)
        ring("wreath", .17, .065, (0, 1.36, .62), m["green"], (math.pi / 2, 0, 0)),
        *bow("wreath_bow", (0, 1.43, .47), .075, m["red"]),
    ]
    for i in range(6):
        t = i * math.pi / 3 + .5
        sled.append(ball("berry", .028, (math.cos(t) * .17, 1.425, .62 + math.sin(t) * .17), m["red"]))
    # Regalos detrás del asiento
    sled += gift("gift_a", (.42, .36, .34), (-.22, 1.03, 1.0), m["green"], m["gold"])
    sled += gift("gift_b", (.36, .34, .26), (.24, 1.03, .96), m["white"], m["red"])
    sled += gift("gift_c", (.28, .26, .22), (.2, 1.03, 1.27), body, accent)
    # Patines de caramelo y guirnalda de luces en cada costado
    for s in (-1, 1):
        x = s * .6
        sled.append(candy("runner", [(x, 1.3, .07), (x, .4, .06), (x, -.8, .06), (x, -1.32, .17), (x, -1.55, .46),
                                     (x, -1.44, .72), (x, -1.24, .70)], .06, stripes))
        for y in (-.7, .1, .8):
            sled.append(tube("strut", [(x, y, .07), (s * .55, y, .25), (s * .42, y, .42)], .04, metal))
        wire = [(s * (.40 + .13 * min(1, (y + 1.1) / .7)), y, .64 + .05 * math.sin(i * math.pi / 2 + .8))
                for i, y in enumerate([-.8 + .21 * k for k in range(10)])]
        sled.append(tube("wire", wire, .012, dark))
        for i, p in enumerate(wire):
            sled.append(ball("bulb", .045, (p[0] + s * .015, p[1], p[2] - .02), lights[i % 4]))
    join(sled, "sled_body", (0, 0, 0))

    pilot = [
        ball("torso", .29, (0, .42, 1.05), body, (1, .8, 1.15)),
        ball("scarf", .2, (0, .4, 1.3), m["red"] if kind != "santa" else m["green"], (1.05, 1.05, .45)),
        tube("scarf_tail", [(.1, .5, 1.3), (.28, .72, 1.42), (.34, 1.0, 1.34)], .05, m["red"] if kind != "santa" else m["green"]),
        ball("helmet", .3, (0, .36, 1.54), body),
        ball("visor", .27, (0, .27, 1.52), m["visor"], (.92, .92, .5)),
        tube("bar", [(-.3, -.12, 1.02), (0, -.18, 1.06), (.3, -.12, 1.02)], .03, dark),
        tube("column", [(0, -.18, 1.06), (0, -.24, .92), (0, -.28, .78)], .035, dark),
    ]
    for s in (-1, 1):
        pilot.append(tube("arm", [(s * .25, .4, 1.18), (s * .38, .15, 1.04), (s * .27, -.1, 1.03)], .075, body))
        pilot.append(ring("cuff", .07, .035, (s * .3, -.03, 1.03), m["white"], (math.pi / 2, 0, 0)))
        pilot.append(ball("glove", .09, (s * .27, -.12, 1.03), accent))
    pilot += accessory(kind, m)
    join(pilot, "pilot", (0, .4, .85))


def export(driver_id):
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_DIR, f"sled_{driver_id}.glb"),
        export_format="GLB", export_yup=True, export_apply=True,
        export_lights=False, export_cameras=False,
    )


def preview():
    """Fila con los 6 trineos ya exportados: comprueba el .glb, no la escena."""
    reset_scene()
    for i, driver_id in enumerate(DRIVERS):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, f"sled_{driver_id}.glb"))
        root = bpy.data.objects.new(f"root_{driver_id}", None)
        bpy.context.scene.collection.objects.link(root)
        for o in set(bpy.data.objects) - before - {root}:
            if o.parent is None:
                o.parent = root
        root.location = ((i % 3) * 2.6 - 2.6, (i // 3) * 3.6, 0)
        root.rotation_euler.z = -0.6 if i < 3 else 2.5
    scene = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=60)
    bpy.context.active_object.data.materials.append(material("snow", (.8, .87, .95), roughness=.9))
    bpy.ops.object.light_add(type="SUN", rotation=(.7, .3, .5))
    bpy.context.active_object.data.energy = 3
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (.4, .55, .8, 1)
    bpy.ops.object.camera_add(location=(0, -9.5, 6), rotation=(1.08, 0, 0))
    scene.camera = bpy.context.active_object
    scene.camera.data.lens = 38
    scene.render.resolution_x, scene.render.resolution_y = 1200, 720
    scene.render.filepath = os.path.join(HERE, "preview.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    for did, (rgb, accent_rgb, kind) in DRIVERS.items():
        reset_scene()
        build_sled(did, rgb, accent_rgb, kind)
        export(did)
    if "--preview" in sys.argv:
        preview()
