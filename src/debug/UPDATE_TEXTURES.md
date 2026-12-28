# Updating Realistic Minimap Textures

When a new *Age of Empires II: Definitive Edition* patch ships (especially if it adds new terrain types, tree species, forage variants, cliffs, or obstacles), run the export script against your updated game install.

## Quick Update

From the repository root:

```powershell
node scripts/update-realistic-assets.mjs
```

The script uses `sharp` (installed as a `devDependency`) to encode WebPs and automatically checks common Steam and Xbox install locations:
- `C:\Program Files (x86)\Steam\steamapps\common\AoE2DE`
- `D:\SteamLibrary\steamapps\common\AoE2DE`
- `E:\SteamLibrary\steamapps\common\AoE2DE`
- `C:\XboxGames\Age of Empires II- Definitive Edition\Content`

If your game is installed elsewhere, pass the path explicitly:

```powershell
node scripts/update-realistic-assets.mjs --aoe2-dir "D:\MyGames\AoE2DE"
```

## What It Regenerates

| Output Folder | Contents |
| --- | --- |
| `public/assets/terrain/` | All 84 unique `512×512` WebP terrain textures referenced by `TERRAIN_TEXTURE_NAMES` in `src/lib/terrainMappings.ts` (DXT1, DXT5, BC7 via `scripts/bc7.mjs`, and uncompressed 32-bit RGBA/BGRA). |
| `public/assets/resources/` | `gold`, `stone`, `oysters`, `forage*` (4 variants), `relic`, and `manifest.json` (`1×` scale WebP; all non-relic facet frames exported). |
| `public/assets/trees/` | 35 tree species, all facet frames as individual WebPs at `0.75×` scale + `manifest.json` (horizontal `anchorX` centered on the trunk base for trees). |
| `public/assets/animals/` | 71 animal & fish idle/underwater WebPs (`1×` scale) + `manifest.json`. |
| `public/assets/cliffs/` | 6 tall cliff sheets (`default`, `sand`, `snow`, `limestone`, `marble`, `terrace`), 4 short cliff sheets (`short_default`, `short_sand`, `short_snow`, `short_marble`), and `manifest.json` (`1×` scale WebP). |
| `public/assets/obstacles/` | Individual WebPs (`0.75×` scale) + `manifest.json`: mountains, land/sea rocks (all rock/mountain facet frames), ruins, monuments, and campaign props. |

The script also regenerates `src/lib/realisticAssetHashes.ts` with per-file 8-char SHA-256 hashes for automatic cache busting.

## Adding New IDs Introduced by a Patch

If a patch adds brand-new IDs (after updating `src/lib/entityMappings.ts` and `src/lib/terrainMappings.ts` per [UPDATE_INSTRUCTIONS.md](./UPDATE_INSTRUCTIONS.md)):

1. **New terrain type:** Add its `.dds` base name (without extension) to `TERRAIN_TEXTURE_NAMES` in `src/lib/terrainMappings.ts` at the new terrain ID index. Re-run the script—it reads that array automatically.
2. **New tree species:** Add the sprite entry to `treeSpecs` in `scripts/update-realistic-assets.mjs`, map its `object_type_id` in `TREE_ID_TO_SPECIES` inside `src/lib/realisticScene.ts`, and add its ID to `TREE_FACET_IDS` in `src/lib/realisticCliffs.ts`.
3. **New forage/resource variant:** Add it to `resourceSpecs` in `scripts/update-realistic-assets.mjs`, `ResourceKey` / `RESOURCE_KEYS` / `resourceVariants` in `src/lib/realisticScene.ts`, and `RESOURCE_AND_ROCK_FACET_IDS` in `src/lib/realisticCliffs.ts`.
4. **New cliff family:** Add its `.sld` to `cliffSpecs` in `scripts/update-realistic-assets.mjs`, add its `[start, end]` range to `CLIFF_ID_RANGES` in `src/lib/realisticCliffs.ts`, and map it in `pickCliffBiome()` inside `src/lib/realisticScene.ts`.
5. **New rock/mountain obstacle:** Add its `.sld` to `obsSpecs` in `scripts/update-realistic-assets.mjs`, map its `object_type_id` in `OBSTACLE_ID_TO_KEY` inside `src/lib/realisticScene.ts`, and add its ID to `RESOURCE_AND_ROCK_FACET_IDS` in `src/lib/realisticCliffs.ts`.
6. **New animal or fish:** Add its `.sld` to `animalSpecs` in `scripts/update-realistic-assets.mjs` and map its `object_type_id` in `ANIMAL_INFO_BY_ID` inside `src/lib/animalMappings.ts`. Cross-check categories (`herdable`, `lurable`, `pushable`, `huntable`, `predator`, `fish`, `gold`, `decorative`) against the AoE2 Wiki wildlife template: <https://ageofempires.fandom.com/wiki/Template:Wildlife_(AoE2)>.

## Notes

- **`n_cliff_marble_x1.sld` / `n_short_marble_cliff_x1.sld`:** Both only contain 23 frames (`0..22`) instead of 24 in AoE2:DE's files; `realisticScene.ts` clamps `facet` to `frames.length - 1` so `facet: 23` renders frame `22`.
- **Wild chickens (`2084`, `2086`, `2088`):** AoE2:DE's `a_hunt_chicken_{A,B,C}` filenames are ordered black/brown/white while the units are ordered brown/white/black; verified directly from `empires2_x2_p1.dat`.

## Verify After Updating

1. Run `npx tsc --noEmit` to confirm types still compile.
2. Toggle **Realistic map** off and on, and check a replay with hills, forests, cliffs, animals, and water.
