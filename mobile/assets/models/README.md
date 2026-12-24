Trineos exportados desde Blender (`sled_<piloto>.glb`). No se cargan sueltos en la app:
`npm run build` en `mobile/game3d/` los incluye dentro de `assets/game/game.js`.

Para regenerarlos, desde `mobile/`:

```
blender --background --python blender/generate_sleds.py
```
