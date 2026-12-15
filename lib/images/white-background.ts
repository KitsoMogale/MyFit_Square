import sharp from "sharp";

const MAX_SIDE = 1600;

/**
 * Removes the photo's background and puts the item on plain white, as a JPEG.
 * Runs locally (no outside service). If removal fails, the photo is still flattened onto white
 * so the listing is never blocked by this step.
 */
export async function whiteBackground(input: Uint8Array): Promise<{ data: Uint8Array<ArrayBuffer>; contentType: string; removed: boolean }> {
  // Shrink first: faster removal and smaller stored images. .rotate() applies the phone's EXIF orientation.
  const png = await sharp(input).rotate().resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  let cutout: Buffer = png, removed = false;
  try {
    const { removeBackground } = await import("@imgly/background-removal-node");
    const blob = await removeBackground(new Blob([new Uint8Array(png)], { type: "image/png" }), { model: "medium", output: { format: "image/png" } });
    cutout = Buffer.from(await blob.arrayBuffer()); removed = true;
  } catch (e) { console.error("Background removal failed; using the original photo.", e); }
  const jpeg = await sharp(cutout).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
  return { data: new Uint8Array(jpeg), contentType: "image/jpeg", removed };
}
