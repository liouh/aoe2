# Updating Realistic Minimap Textures

When a new *Age of Empires II: Definitive Edition* patch ships (especially if it adds new terrain types, tree species, forage variants, cliffs, or obstacles), run the export script against your updated game install.

## Quick Update

From the repository root:

```powershell
node scripts/update-realistic-assets.mjs
```

The script has **zero external dependencies** (Node built-ins only) and automatically checks common Steam and Xbox install locations:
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
| `public/terrain/` | Unique `512×512` PNG terrain textures referenced by `TERRAIN_TEXTURE_NAMES` in `src/lib/terrainMappings.ts` (DXT1 & DXT5 DDS sources). |
| `public/resources/` | `gold.png`, `stone.png`, `forage*.png` (4 variants), `relic.png`, `manifest.json`, and the multi-species `trees.png` + `trees.json` atlas (35 species × up to 4 frames at `0.75×` scale). |
| `public/cliffs/` | 6 tall cliff sheets (`default`, `sand`, `snow`, `limestone`, `marble`, `terrace`), 4 short cliff sheets (`short_default`, `short_sand`, `short_snow`, `short_marble`), and `manifest.json` (`1×` scale). |
| `public/obstacles/` | `obstacles.png` + `obstacles.json` (`1×` scale): 11 mountains, 12 land rocks, and 2 sea rocks. |

## Adding New IDs Introduced by a Patch

If a patch adds brand-new IDs (after updating `src/lib/entityMappings.ts` and `src/lib/terrainMappings.ts` per [UPDATE_INSTRUCTIONS.md](./UPDATE_INSTRUCTIONS.md)):

1. **New terrain type:** Add its `.dds` base name (without extension) to `TERRAIN_TEXTURE_NAMES` in `src/lib/terrainMappings.ts` at the new terrain ID index. Re-run the script—it reads that array automatically.
2. **New tree species:** Add the sprite entry to `treeSpecs` in `scripts/update-realistic-assets.mjs` and map its `object_type_id` in `TREE_ID_TO_SPECIES` inside `src/lib/realisticResources.ts`.
3. **New forage variant:** Add it to `resourceSpecs` in `scripts/update-realistic-assets.mjs`, `RESOURCE_KEYS` / `buildVariantMaps()` in `src/lib/realisticResources.ts`.
4. **New cliff family:** Add its `.sld` to `cliffSpecs` in `scripts/update-realistic-assets.mjs`, add its `[start, end]` range to `CLIFF_ID_RANGES`, and map it in `pickCliffBiome()` inside `src/lib/realisticCliffs.ts`.
5. **New rock/mountain obstacle:** Add its `.sld` to `obsSpecs` in `scripts/update-realistic-assets.mjs` and map its `object_type_id` in `OBSTACLE_ID_TO_KEY` inside `src/lib/realisticCliffs.ts`.

## Known Skipped / Fallback Assets

- **`g_kf1.dds` (Corruption):** Uncompressed 32-bit RGBA; falls back to `g_bla`.
- **`g_pm1–2.dds`, `g_pc1–3.dds` (Pastures):** BC7 (`DX10` DXGI 98); fall back to `g_fm1–2` / `g_fc1–3`.
- **`s_panda_rock_x1.sld` (Panda Rock `2082`):** 1,450-frame animated scenario prop whose frame 0 is empty (`mask: 0x0`).

## Verify After Updating

1. Run `npx tsc --noEmit` to confirm types still compile.
2. Hard-refresh (`Ctrl+Shift+R`) the browser so cached PNGs/JSON manifests are reloaded.
3. Toggle **Realistic terrain** off and on, and check a replay with hills, forests, cliffs, and water.
