"""
Genera en Blender los karts 3D originales de Turbo Rally y los exporta a glTF (.glb)
dentro de mobile/assets/models/, que es de donde los carga la app Flutter.

Uso (desde la carpeta mobile/):
    blender --background --python blender/generate_karts.py

Cada piloto tiene su color. El kart mira hacia -Y en Blender; el exportador glTF
convierte Z-arriba (Blender) a Y-arriba (glTF) automáticamente.
Puedes abrir el resultado en Blender (File > Import > glTF) y retocarlo a mano.
"""

import math
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(HERE, "..", "assets", "models"))

# Mismos ids y colores que lib/domain/catalog.dart
DRIVERS = {
    "nova": (1.00, 0.48, 0.10),
    "brix": (0.85, 0.11, 0.11),
    "tico": (0.10, 0.60, 0.95),
    "mara": (0.20, 0.75, 0.30),
}


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, rgb, metallic=0.0, roughness=0.5):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def finish(obj, name, mat, smooth=False):
    obj.name = name
    obj.data.materials.append(mat)
    if smooth:
        bpy.ops.object.shade_smooth()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return obj


def box(name, size, location, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.active_object
    obj.scale = size
    return finish(obj, name, mat)


def wheel(name, location, mat):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=24, radius=0.28, depth=0.24, location=location, rotation=(0, math.pi / 2, 0)
    )
    return finish(bpy.context.active_object, name, mat, smooth=True)


def build_kart(driver_id, rgb):
    body = material(f"{driver_id}_body", rgb, metallic=0.3, roughness=0.35)
    dark = material("dark", (0.05, 0.05, 0.06), roughness=0.8)
    metal = material("metal", (0.7, 0.7, 0.72), metallic=1.0, roughness=0.25)
    skin = material("helmet_visor", (0.08, 0.1, 0.15), metallic=0.6, roughness=0.1)

    parts = [
        # Chasis y carrocería
        box("chassis", (1.1, 1.9, 0.18), (0, 0, 0.30), dark),
        box("body", (0.9, 1.3, 0.25), (0, 0.05, 0.50), body),
        box("nose", (0.7, 0.45, 0.18), (0, -0.95, 0.42), body),
        box("bumper", (1.2, 0.15, 0.12), (0, -1.15, 0.30), metal),
        # Asiento y alerón
        box("seat", (0.5, 0.35, 0.45), (0, 0.45, 0.80), dark),
        box("spoiler_l", (0.06, 0.08, 0.35), (-0.4, 0.95, 0.80), metal),
        box("spoiler_r", (0.06, 0.08, 0.35), (0.4, 0.95, 0.80), metal),
        box("spoiler", (1.2, 0.25, 0.05), (0, 0.98, 1.0), body),
        # Escape
        box("exhaust_l", (0.1, 0.3, 0.1), (-0.25, 1.0, 0.45), metal),
        box("exhaust_r", (0.1, 0.3, 0.1), (0.25, 1.0, 0.45), metal),
        # Ruedas (objetos separados para poder animarlas)
        wheel("wheel_fl", (-0.68, -0.68, 0.28), dark),
        wheel("wheel_fr", (0.68, -0.68, 0.28), dark),
        wheel("wheel_rl", (-0.70, 0.70, 0.30), dark),
        wheel("wheel_rr", (0.70, 0.70, 0.30), dark),
    ]

    # Volante
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.16, minor_radius=0.03, location=(0, -0.2, 0.95), rotation=(math.radians(60), 0, 0)
    )
    parts.append(finish(bpy.context.active_object, "steering_wheel", dark, smooth=True))

    # Piloto: torso + casco del color del piloto + visera
    parts.append(box("torso", (0.4, 0.3, 0.4), (0, 0.3, 1.15), body))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.23, location=(0, 0.25, 1.55))
    parts.append(finish(bpy.context.active_object, "helmet", body, smooth=True))
    box("visor", (0.34, 0.08, 0.12), (0, 0.04, 1.57), skin)

    # Agrupar todo bajo un objeto raíz con el nombre del kart
    root = bpy.data.objects.new(f"kart_{driver_id}", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in bpy.context.scene.objects:
        if obj is not root and obj.parent is None:
            obj.parent = root

    # Luz y cámara de referencia (no se exportan; solo para previsualizar en Blender)
    bpy.ops.object.light_add(type="SUN", location=(3, -3, 5))


def export(driver_id):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, f"kart_{driver_id}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_lights=False,
        export_cameras=False,
    )
    print(f"[Turbo Rally] exportado {path}")


if __name__ == "__main__":
    for driver_id, rgb in DRIVERS.items():
        reset_scene()
        build_kart(driver_id, rgb)
        export(driver_id)
