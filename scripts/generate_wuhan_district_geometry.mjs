import fs from "node:fs";

const sourcePath = new URL("../data/wuhan-market-map/source/wuhan-420100.geojson", import.meta.url);
const targetPath = new URL("../src/data/wuhan-district-geometry.ts", import.meta.url);
const sourceRevision = "12d55f565d011fe55f422bb1e20225b744730b27";
const geojson = JSON.parse(fs.readFileSync(sourcePath, "utf8"));

if (geojson.type !== "FeatureCollection" || geojson.features.length !== 13) {
  throw new Error("Expected the pinned Wuhan 13-district FeatureCollection");
}

const width = 1000;
const height = 760;
const padding = 24;
const coordinates = [];

function collectCoordinates(value) {
  if (Array.isArray(value) && typeof value[0] === "number") {
    coordinates.push(value);
    return;
  }
  for (const child of value) collectCoordinates(child);
}

for (const feature of geojson.features) collectCoordinates(feature.geometry.coordinates);

const longitudes = coordinates.map((point) => point[0]);
const latitudes = coordinates.map((point) => point[1]);
const minLatitude = Math.min(...latitudes);
const maxLatitude = Math.max(...latitudes);
const meanLatitude = (minLatitude + maxLatitude) / 2;
const longitudeCorrection = Math.cos((meanLatitude * Math.PI) / 180);
const projectedLongitudes = longitudes.map((longitude) => longitude * longitudeCorrection);
const minX = Math.min(...projectedLongitudes);
const maxX = Math.max(...projectedLongitudes);
const minY = minLatitude;
const maxY = maxLatitude;
const spanX = maxX - minX;
const spanY = maxY - minY;
const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanY);
const offsetX = (width - spanX * scale) / 2 - minX * scale;
const offsetY = (height - spanY * scale) / 2 + maxY * scale;

function project(point) {
  return [
    Number((point[0] * longitudeCorrection * scale + offsetX).toFixed(1)),
    Number((-point[1] * scale + offsetY).toFixed(1))
  ];
}

function pointSegmentDistance(point, start, end) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  if (dx === 0 && dy === 0) return Math.hypot(point[0] - start[0], point[1] - start[1]);
  const t = Math.max(0, Math.min(1,
    ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy)
  ));
  return Math.hypot(
    point[0] - (start[0] + t * dx),
    point[1] - (start[1] + t * dy)
  );
}

function simplifyOpen(points, tolerance) {
  if (points.length <= 2) return points;
  let maximum = tolerance;
  let splitIndex = -1;
  for (let index = 1; index < points.length - 1; index += 1) {
    const distance = pointSegmentDistance(points[index], points[0], points[points.length - 1]);
    if (distance > maximum) {
      maximum = distance;
      splitIndex = index;
    }
  }
  if (splitIndex < 0) return [points[0], points[points.length - 1]];
  const left = simplifyOpen(points.slice(0, splitIndex + 1), tolerance);
  const right = simplifyOpen(points.slice(splitIndex), tolerance);
  return left.slice(0, -1).concat(right);
}

function simplifyClosed(points, tolerance) {
  let ring = points;
  if (ring.length > 1 &&
      ring[0][0] === ring[ring.length - 1][0] &&
      ring[0][1] === ring[ring.length - 1][1]) {
    ring = ring.slice(0, -1);
  }
  if (ring.length <= 4) return ring;

  let farthestIndex = 1;
  let farthestDistance = -1;
  for (let index = 1; index < ring.length; index += 1) {
    const dx = ring[index][0] - ring[0][0];
    const dy = ring[index][1] - ring[0][1];
    const distance = dx * dx + dy * dy;
    if (distance > farthestDistance) {
      farthestDistance = distance;
      farthestIndex = index;
    }
  }

  const firstArc = simplifyOpen(ring.slice(0, farthestIndex + 1), tolerance);
  const secondArc = simplifyOpen(ring.slice(farthestIndex).concat([ring[0]]), tolerance);
  const simplified = firstArc.slice(0, -1).concat(secondArc.slice(0, -1));
  return simplified.length >= 3 ? simplified : ring;
}

const labels = {
  "420102": "江岸",
  "420103": "江汉",
  "420104": "硚口",
  "420105": "汉阳",
  "420106": "武昌",
  "420107": "青山",
  "420111": "洪山",
  "420112": "东西湖",
  "420113": "经开区",
  "420114": "蔡甸",
  "420115": "江夏",
  "420116": "黄陂",
  "420117": "新洲"
};

const shapes = geojson.features.map((feature) => {
  const properties = feature.properties;
  const polygons = feature.geometry.type === "Polygon"
    ? [feature.geometry.coordinates]
    : feature.geometry.coordinates;
  const segments = [];

  for (const polygon of polygons) {
    for (const ring of polygon) {
      const simplified = simplifyClosed(ring.map(project), 0.55);
      if (simplified.length < 3) continue;
      const commands = simplified.map((point, index) =>
        (index === 0 ? "M" : "L") + point[0] + " " + point[1]
      );
      segments.push(commands.join(" ") + "Z");
    }
  }

  const anchor = properties.centroid || properties.center;
  const [x, y] = project(anchor);
  const code = String(properties.adcode);
  return {
    code,
    name: properties.name,
    label: labels[code] || properties.name.replace(/区$/, ""),
    x,
    y,
    path: segments.join(" ")
  };
});

const output = [
  "// Generated from DataV.GeoAtlas / china-geojson-offline Wuhan city snapshot.",
  "// Source file: data/wuhan-market-map/source/wuhan-420100.geojson",
  "// Upstream blob: https://github.com/xiedajian/china-geojson-offline/blob/" + sourceRevision + "/data/cities/420100.json",
  "// Coordinate system: GCJ-02. Projection: local equirectangular, x=longitude*cos(mean latitude), y=latitude.",
  "// A single aspect-preserving scale is applied to both axes; no vertical flattening or anisotropic stretching.",
  "// Boundaries are for visualization only, not cadastral/survey or legal boundary use.",
  "export type WuhanDistrictShape = { code: string; name: string; label: string; x: number; y: number; path: string };",
  'export const WUHAN_MAP_VIEWBOX = "0 0 1000 760";',
  "export const WUHAN_MAP_SOURCE = {",
  '  name: "DataV.GeoAtlas / china-geojson-offline",',
  '  url: "https://github.com/xiedajian/china-geojson-offline",',
  '  sourceRevision: "' + sourceRevision + '",',
  '  coordinateSystem: "GCJ-02",',
  '  projection: "local equirectangular; longitude scaled by cos(mean latitude); aspect-preserving uniform scale",',
  "  simplificationTolerancePx: 0.55,",
  '  note: "行政区边界仅用于可视化；不作为测绘、权属或法定边界依据。" ',
  "} as const;",
  "export const WUHAN_DISTRICT_SHAPES: WuhanDistrictShape[] = " + JSON.stringify(shapes) + ";"
].join("\n") + "\n";

fs.writeFileSync(targetPath, output, "utf8");
console.log("WUHAN_GEOMETRY_GENERATED districts=" + shapes.length +
  " sourceCoordinates=" + coordinates.length +
  " pathVertices=" + shapes.reduce((total, shape) => total + (shape.path.match(/[ML]/g) || []).length, 0));
