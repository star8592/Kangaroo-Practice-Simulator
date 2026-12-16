export type MapPoint = { x: number; y: number };
export type MapCamera = MapPoint & { zoom: number };
export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 760;
export const MIN_ZOOM = 0.75;
export const MAX_ZOOM = 8;
export const HOME_CAMERA: MapCamera = { x: 0, y: 0, zoom: 1 };
export const MAP_CENTER: MapPoint = { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function constrainCamera(camera: MapCamera): MapCamera {
  const zoom = clamp(camera.zoom, MIN_ZOOM, MAX_ZOOM);
  const width = MAP_WIDTH / zoom;
  const height = MAP_HEIGHT / zoom;
  return {
    zoom,
    x: width >= MAP_WIDTH ? (MAP_WIDTH - width) / 2 : clamp(camera.x, 0, MAP_WIDTH - width),
    y: height >= MAP_HEIGHT ? (MAP_HEIGHT - height) / 2 : clamp(camera.y, 0, MAP_HEIGHT - height)
  };
}

// Points are in the fixed 1000 x 760 viewport, not moving world coordinates.
export function moveCamera(camera: MapCamera, from: MapPoint, to: MapPoint, factor = 1): MapCamera {
  if (!Number.isFinite(factor) || factor <= 0) return camera;
  const zoom = clamp(camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  return constrainCamera({
    zoom,
    x: camera.x + from.x / camera.zoom - to.x / zoom,
    y: camera.y + from.y / camera.zoom - to.y / zoom
  });
}

export function cameraViewBox(camera: MapCamera): string {
  return [camera.x, camera.y, MAP_WIDTH / camera.zoom, MAP_HEIGHT / camera.zoom].join(" ");
}

export function viewportPoint(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }): MapPoint {
  const scale = Math.min(rect.width / MAP_WIDTH, rect.height / MAP_HEIGHT);
  if (!(scale > 0)) return MAP_CENTER;
  return {
    x: (clientX - rect.left - (rect.width - MAP_WIDTH * scale) / 2) / scale,
    y: (clientY - rect.top - (rect.height - MAP_HEIGHT * scale) / 2) / scale
  };
}

export function focusDistrictPath(path: string): MapCamera {
  const points = Array.from(path.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g), m => ({ x: Number(m[1]), y: Number(m[2]) }));
  if (!points.length) return HOME_CAMERA;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const zoom = clamp(Math.min(MAP_WIDTH / Math.max(1, (right - left) * 1.25), MAP_HEIGHT / Math.max(1, (bottom - top) * 1.25)), MIN_ZOOM, MAX_ZOOM);
  return constrainCamera({ zoom, x: (left + right - MAP_WIDTH / zoom) / 2, y: (top + bottom - MAP_HEIGHT / zoom) / 2 });
}
