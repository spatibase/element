import type { GeoJSONFeature, Group } from '../types/geojson'

/** The features a point may snap to: those of a hidden group are not on the map. `findSnapPoint` skips hidden features itself. */
export function snapTargets({ features, groups }: { features: GeoJSONFeature[]; groups: Group[] }): GeoJSONFeature[] {
  const hidden = new Set(groups.filter((g) => g.hidden).map((g) => g.id))
  return hidden.size === 0 ? features : features.filter((f) => !f.groupId || !hidden.has(f.groupId))
}
