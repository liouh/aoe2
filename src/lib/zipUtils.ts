import JSZip from "jszip";

/**
 * Checks if a buffer is a ZIP file and extracts the first .aoe2record file if it is.
 * @param buffer The input buffer (could be ZIP or raw replay)
 * @param filename The initial filename
 * @returns An object containing the (possibly extracted) buffer and filename
 */
export async function ensureUnzipped(
  buffer: ArrayBuffer,
  filename: string
): Promise<{ buffer: ArrayBuffer; filename: string }> {
  if (buffer.byteLength < 4) return { buffer, filename };
  const uint8 = new Uint8Array(buffer, 0, 4);
  // ZIP magic number: PK\x03\x04
  if (
    uint8[0] === 0x50 &&
    uint8[1] === 0x4b &&
    uint8[2] === 0x03 &&
    uint8[3] === 0x04
  ) {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(buffer);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to extract ZIP";
      throw new Error(msg);
    }
    const recordFile = Object.values(zip.files).find((f) =>
      f.name.toLowerCase().endsWith(".aoe2record")
    );
    if (!recordFile) {
      throw new Error("No .aoe2record file found in ZIP");
    }
    return {
      buffer: await recordFile.async("arraybuffer"),
      filename: recordFile.name,
    };
  }
  return { buffer, filename };
}
