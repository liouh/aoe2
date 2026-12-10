import { sendGAEvent } from "@next/third-parties/google";

const reportedUnknownIds = new Set<string>();

export function reportUnknownId(objectType: string, objectId: number): void {
  if (typeof window === "undefined" || !process.env.NEXT_PUBLIC_GA_ID) return;
  if (!Number.isFinite(objectId)) return;

  const key = `${objectType}:${objectId}`;
  if (reportedUnknownIds.has(key)) return;
  reportedUnknownIds.add(key);

  try {
    sendGAEvent("event", "unknown_id", {
      object_type: objectType,
      object_id: objectId,
    });
  } catch {
    // Silently ignore GA failures if blocked or uninitialized
  }
}
