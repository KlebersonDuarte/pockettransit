import NativeTransitCore from '../native/NativeTransitCore';

export type Place = { lat: number; lon: number };
export type WalkingEstimate = { meters: number; seconds: number };
export type CoreFailure = 'storage_full' | 'core_unavailable' | 'unexpected';

const KNOWN_FAILURES: readonly string[] = ['storage_full', 'core_unavailable'];

function requireCore() {
  if (!NativeTransitCore) {
    throw Object.assign(new Error('Native core is missing'), {
      code: 'core_unavailable',
    });
  }
  return NativeTransitCore;
}

export async function prepareBundledCity(): Promise<string> {
  const { mapPath } = await requireCore().prepareBundledCity();
  return mapPath;
}

export async function estimateWalk(
  from: Place,
  to: Place,
): Promise<WalkingEstimate> {
  return requireCore().walkingEstimate(from.lat, from.lon, to.lat, to.lon);
}

export function failureOf(error: unknown): CoreFailure {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && KNOWN_FAILURES.includes(code)
    ? (code as CoreFailure)
    : 'unexpected';
}
