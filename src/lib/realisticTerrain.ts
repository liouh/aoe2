import { getTerrainTextureName, getTerrainWaterDepth, TERRAIN_TEXTURE_NAMES } from "./terrainMappings";
import { withAssetVersion } from "./realisticAssetHashes";

export interface TerrainTile {
  terrain_type?: number;
  elevation?: number;
  unknown3?: number; // Secondary layer terrain ID (65535 when none)
}

const TEX_SIZE = 512;
const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadTextureImage(name: string): Promise<HTMLImageElement | null> {
  const existing = imageCache.get(name);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = withAssetVersion(`assets/terrain/${name}.webp`);
  });
  imageCache.set(name, promise);
  return promise;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Failed to create WebGL shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`WebGL shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error("Failed to create WebGL program");
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`WebGL program link error: ${info}`);
  }
  return prog;
}

const VERT_SHADER = `#version 300 es
precision highp float;

in vec2 aMap;
in vec3 aNormal;
uniform vec2 uSize;

out vec2 vMap;
out vec3 vNormal;

void main() {
  vMap = aMap;
  vNormal = aNormal;
  float sumSize = uSize.x + uSize.y;
  float ndcX = (2.0 * (aMap.x + aMap.y) / sumSize) - 1.0;
  float ndcY = 1.0 - (2.0 * (aMap.y + uSize.x - aMap.x) / sumSize);
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
}
`;

function buildFragShader(layerCount: number): string {
  const count = Math.max(1, layerCount);
  return `#version 300 es
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray uArt;
uniform sampler2D uTiles;
uniform sampler2D uOverlay;
uniform vec2 uSize;
uniform float uWet[${count}];
uniform float uRoad[${count}];

in vec2 vMap;
in vec3 vNormal;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float kind(vec2 tile) {
  ivec2 c = ivec2(clamp(tile, vec2(0.0), uSize - 1.0));
  return floor(texelFetch(uTiles, c, 0).r * 255.0 + 0.5);
}

float overlayKind(vec2 tile) {
  ivec2 c = ivec2(clamp(tile, vec2(0.0), uSize - 1.0));
  return floor(texelFetch(uOverlay, c, 0).r * 255.0 + 0.5);
}

void main() {
  vec2 q = vMap - 0.5;
  vec2 i = floor(q);
  vec2 f = fract(q);
  vec4 near = vec4(
    (1.0 - f.x) * (1.0 - f.y),
    f.x * (1.0 - f.y),
    (1.0 - f.x) * f.y,
    f.x * f.y
  );
  vec4 baseId = vec4(
    kind(i),
    kind(i + vec2(1.0, 0.0)),
    kind(i + vec2(0.0, 1.0)),
    kind(i + vec2(1.0, 1.0))
  );
  vec4 ovId = vec4(
    overlayKind(i),
    overlayKind(i + vec2(1.0, 0.0)),
    overlayKind(i + vec2(0.0, 1.0)),
    overlayKind(i + vec2(1.0, 1.0))
  );
  vec2 dx = dFdx(vMap) / 10.0;
  vec2 dy = dFdy(vMap) / 10.0;

  vec4 depth = vec4(
    uWet[int(baseId.x)],
    uWet[int(baseId.y)],
    uWet[int(baseId.z)],
    uWet[int(baseId.w)]
  );
  float water = dot(near, depth);

  // 1. Sample base terrain with ragged noise-blended borders
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int k = 0; k < 4; k++) {
    float share = dot(near, vec4(equal(baseId, vec4(baseId[k]))));
    vec2 shift = vec2(baseId[k] * 17.3, baseId[k] * 5.1);
    float rough = 0.55 * noise(vMap * 2.3 + shift)
                + 0.30 * noise(vMap * 6.0 + shift)
                + 0.15 * noise(vMap * 17.0 + shift);
    float w = near[k] / max(share, 0.001) * pow(share * (0.35 + rough * 1.3), 5.0);
    sum += textureGrad(uArt, vec3(vMap / 10.0, baseId[k]), dx, dy).rgb * w;
    total += w;
  }

  vec3 ground = sum / max(total, 1e-9);

  // 2. Blend secondary terrain layer overlay (patchy land/roads, smooth 30% water)
  vec3 ovSum = vec3(0.0);
  float ovTotal = 0.0;
  float ovCov = 0.0;
  float ovRoad = 0.0;
  for (int k = 0; k < 4; k++) {
    if (ovId[k] >= 254.5) continue;
    float share = dot(near, vec4(equal(ovId, vec4(ovId[k]))));
    vec2 shift = vec2(ovId[k] * 17.3 + 41.7, ovId[k] * 5.1 + 19.3);
    float rough = 0.55 * noise(vMap * 2.3 + shift)
                + 0.30 * noise(vMap * 6.0 + shift)
                + 0.15 * noise(vMap * 17.0 + shift);
    float w = near[k] / max(share, 0.001) * pow(share * (0.35 + rough * 1.3), 5.0);
    ovSum += textureGrad(uArt, vec3(vMap / 10.0, ovId[k]), dx, dy).rgb * w;
    ovTotal += w;
    ovCov += near[k];
    ovRoad += near[k] * uRoad[int(ovId[k])];
  }
  if (ovTotal > 0.0) {
    // Count base neighbors whose texture already matches an active overlay ID so
    // transitions into a solid chunk of the same terrain have no visible border.
    float matchCov = ovCov;
    for (int k = 0; k < 4; k++) {
      if (ovId[k] < 254.5) continue;
      if (any(equal(ovId, vec4(baseId[k])))) matchCov += near[k];
    }
    vec3 ovColor = ovSum / ovTotal;
    if (water > 0.0) {
      ground = mix(ground, ovColor, clamp(ovCov, 0.0, 1.0) * 0.30);
    } else {
      float roadFrac = clamp(ovRoad / max(ovCov, 0.001), 0.0, 1.0);
      float patchNoise = 0.50 * noise(vMap * 1.4 + 7.3)
                       + 0.30 * noise(vMap * 3.8 + 23.1)
                       + 0.20 * noise(vMap * 9.5 + 51.7);
      float target = mix(0.50, 0.80, roadFrac);
      float edge = 1.0 - target;
      float ovMask = smoothstep(edge - 0.14, edge + 0.14, patchNoise) * clamp(matchCov, 0.0, 1.0);
      ground = mix(ground, ovColor, ovMask);
    }
  }

  // Sun positioned to the right (~3 o'clock / screen-right).
  vec3 sun = normalize(vec3(0.6, 1.0, 0.6));
  vec3 n = normalize(vNormal);
  float light = clamp(1.0 + (dot(n, sun) / sun.y - 1.0) * 1.15, 0.55, 1.32);

  // Gentle contrast & warmth finish
  vec3 lit = ground * light;
  lit = mix(lit, lit * lit * (3.0 - 2.0 * lit), 0.18) * vec3(1.0, 0.95, 0.95);
  outColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
}
`;
}

/**
 * Renders an AoE2:DE map into an offscreen HTMLCanvasElement using WebGL 2,
 * local 512×512 terrain textures from /terrain/*.png, ragged noise-blended
 * tile boundaries, and static top-lit elevation normal shading.
 *
 * The projection aligns pixel-for-pixel with Minimap.tsx's flat isometric
 * diamond: rx = y, ry = sizeX - x.
 */
export async function renderRealisticTerrain(
  tiles: TerrainTile[],
  sizeX: number,
  sizeY: number,
  targetWidth: number,
  targetHeight: number,
  isCancelled?: () => boolean,
  onProgress?: (loaded: number, total: number) => void
): Promise<HTMLCanvasElement | null> {
  if (typeof document === "undefined" || sizeX <= 0 || sizeY <= 0) return null;

  const uniqueNames: string[] = [];
  const nameToLayer = new Map<string, number>();
  const tileLayers = new Uint8Array(sizeX * sizeY);
  const overlayLayers = new Uint8Array(sizeX * sizeY);
  overlayLayers.fill(255);

  const registerTex = (texName: string): number => {
    let layer = nameToLayer.get(texName);
    if (layer === undefined) {
      layer = uniqueNames.length;
      nameToLayer.set(texName, layer);
      uniqueNames.push(texName);
    }
    return layer;
  };

  for (let i = 0; i < sizeX * sizeY; i++) {
    tileLayers[i] = registerTex(getTerrainTextureName(tiles[i]?.terrain_type));
    const ov = tiles[i]?.unknown3;
    if (typeof ov === "number" && ov >= 0 && ov < TERRAIN_TEXTURE_NAMES.length) {
      overlayLayers[i] = registerTex(getTerrainTextureName(ov));
    }
  }

  let loadedCount = 0;
  const totalCount = uniqueNames.length;
  onProgress?.(0, totalCount);
  const images = await Promise.all(
    uniqueNames.map((name) =>
      loadTextureImage(name).then((img) => {
        loadedCount++;
        if (!isCancelled?.()) onProgress?.(loadedCount, totalCount);
        return img;
      })
    )
  );
  if (isCancelled?.()) return null;

  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
    premultipliedAlpha: false,
  });
  if (!gl) {
    console.warn("WebGL 2 unavailable; falling back to classic minimap terrain.");
    return null;
  }

  const maxDim = Math.min(5760, gl.getParameter(gl.MAX_VIEWPORT_DIMS)?.[0] ?? 5760);
  const scale = Math.min(1, maxDim / Math.max(targetWidth, targetHeight));
  canvas.width = Math.max(1, Math.round(targetWidth * scale));
  canvas.height = Math.max(1, Math.round(targetHeight * scale));
  gl.viewport(0, 0, canvas.width, canvas.height);

  const vw = sizeX + 1;
  const vh = sizeY + 1;
  const cornerElev = new Float32Array(vw * vh);
  const tileElev = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(sizeX - 1, x));
    const cy = Math.max(0, Math.min(sizeY - 1, y));
    return tiles[cy * sizeX + cx]?.elevation ?? 0;
  };
  for (let y = 0; y < vh; y++) {
    for (let x = 0; x < vw; x++) {
      cornerElev[y * vw + x] =
        (tileElev(x - 1, y - 1) + tileElev(x, y - 1) + tileElev(x - 1, y) + tileElev(x, y)) * 0.25;
    }
  }

  const vertexData = new Float32Array(vw * vh * 5);
  const elevScale = 0.55;
  const getCorner = (x: number, y: number) =>
    cornerElev[Math.max(0, Math.min(vh - 1, y)) * vw + Math.max(0, Math.min(vw - 1, x))];

  for (let y = 0; y < vh; y++) {
    for (let x = 0; x < vw; x++) {
      const idx = (y * vw + x) * 5;
      const hL = getCorner(x - 1, y);
      const hR = getCorner(x + 1, y);
      const hD = getCorner(x, y - 1);
      const hU = getCorner(x, y + 1);
      const nx = (hL - hR) * elevScale;
      const ny = 2.0;
      const nz = (hD - hU) * elevScale;
      const len = Math.hypot(nx, ny, nz) || 1;
      vertexData[idx] = x;
      vertexData[idx + 1] = y;
      vertexData[idx + 2] = nx / len;
      vertexData[idx + 3] = ny / len;
      vertexData[idx + 4] = nz / len;
    }
  }

  const indices = new Uint32Array(sizeX * sizeY * 6);
  let p = 0;
  for (let y = 0; y < sizeY; y++) {
    for (let x = 0; x < sizeX; x++) {
      const a = y * vw + x;
      const b = a + 1;
      const c = a + vw;
      const d = c + 1;
      indices[p++] = a;
      indices[p++] = b;
      indices[p++] = c;
      indices[p++] = b;
      indices[p++] = d;
      indices[p++] = c;
    }
  }

  const prog = createProgram(gl, VERT_SHADER, buildFragShader(uniqueNames.length));
  gl.useProgram(prog);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertexData, gl.STATIC_DRAW);

  const aMap = gl.getAttribLocation(prog, "aMap");
  const aNormal = gl.getAttribLocation(prog, "aNormal");
  gl.enableVertexAttribArray(aMap);
  gl.vertexAttribPointer(aMap, 2, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(aNormal);
  gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 20, 8);

  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  const artTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, artTex);
  gl.texImage3D(
    gl.TEXTURE_2D_ARRAY,
    0,
    gl.RGBA8,
    TEX_SIZE,
    TEX_SIZE,
    uniqueNames.length,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null
  );

  const scratchCanvas = document.createElement("canvas");
  scratchCanvas.width = TEX_SIZE;
  scratchCanvas.height = TEX_SIZE;
  const sctx = scratchCanvas.getContext("2d");

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    if (!sctx) break;
    if (img) {
      sctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
      sctx.drawImage(img, 0, 0, TEX_SIZE, TEX_SIZE);
    } else {
      sctx.fillStyle = "#5a7a42";
      sctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    }
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      i,
      TEX_SIZE,
      TEX_SIZE,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      scratchCanvas
    );
  }

  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  if (aniso) {
    const maxAniso = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) ?? 1;
    gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

  const tileTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, tileTex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, sizeX, sizeY, 0, gl.RED, gl.UNSIGNED_BYTE, tileLayers);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);

  const overlayTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, overlayTex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, sizeX, sizeY, 0, gl.RED, gl.UNSIGNED_BYTE, overlayLayers);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);

  gl.uniform1i(gl.getUniformLocation(prog, "uArt"), 0);
  gl.uniform1i(gl.getUniformLocation(prog, "uTiles"), 1);
  gl.uniform1i(gl.getUniformLocation(prog, "uOverlay"), 2);
  gl.uniform2f(gl.getUniformLocation(prog, "uSize"), sizeX, sizeY);
  gl.uniform1fv(
    gl.getUniformLocation(prog, "uWet"),
    new Float32Array(uniqueNames.map(getTerrainWaterDepth))
  );
  gl.uniform1fv(
    gl.getUniformLocation(prog, "uRoad"),
    new Float32Array(uniqueNames.map((n) => (/^g_(rd|sr)/.test(n) ? 1.0 : 0.0)))
  );

  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);

  // Copy result into a plain 2D canvas and immediately release the WebGL context.
  const outCanvas = document.createElement("canvas");
  outCanvas.width = canvas.width;
  outCanvas.height = canvas.height;
  const outCtx = outCanvas.getContext("2d");
  if (outCtx) {
    outCtx.drawImage(canvas, 0, 0);
  }

  gl.deleteTexture(artTex);
  gl.deleteTexture(tileTex);
  gl.deleteBuffer(vbo);
  gl.deleteBuffer(ebo);
  gl.deleteVertexArray(vao);
  gl.deleteProgram(prog);
  gl.getExtension("WEBGL_lose_context")?.loseContext();

  return outCanvas;
}
