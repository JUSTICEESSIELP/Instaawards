import { geoDistance, geoGraticule10, geoOrthographic, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import world from "world-atlas/countries-110m.json";
import positions from "./chapter-countries.json";

// Label coordinates from Natural Earth Admin 0 Countries.
export const countryCenters = positions;

const globeSurface = { type: "Sphere" };
const land = feature(world, world.objects.land);
const borders = mesh(world, world.objects.countries, (left, right) => left !== right);
const graticule = geoGraticule10();
const initialRotation = [27, -10, 0];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function mountChapterGlobe(stage, countries, onSelect) {
  const canvas = stage.querySelector("canvas");
  const overlay = stage.querySelector(".globe-pins");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");

  const projection = geoOrthographic().clipAngle(90).precision(0.5);
  const path = geoPath(projection, context);
  const listeners = new AbortController();
  const eventOptions = { signal: listeners.signal };
  let rotation = initialRotation.slice();
  let selected = "";
  let frame = 0;
  let drag = null;

  const markers = new Map(countries.flatMap(({ code, label, chapters }) => {
    if (!Object.hasOwn(countryCenters, code)) return [];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "globe-pin";
    button.dataset.country = code;
    button.setAttribute("aria-label", label + " · " + chapters.length + (chapters.length === 1 ? " chapter" : " chapters"));
    button.setAttribute("aria-pressed", "false");
    const caption = document.createElement("span");
    caption.className = "globe-pin-label";
    caption.textContent = label;
    button.append(caption);
    button.addEventListener("click", () => onSelect(code), eventOptions);
    overlay.append(button);
    return [[code, { button, point: countryCenters[code] }]];
  }));

  function stroke(geometry, color, width) {
    context.beginPath();
    path(geometry);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }

  function draw() {
    frame = 0;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const center = [width * 0.5, height * 0.52];
    const radius = Math.min(width, height) * 0.44;
    projection.translate(center).scale(radius).rotate(rotation);

    const ocean = context.createRadialGradient(center[0] - radius * 0.42, center[1] - radius * 0.4, 0, center[0], center[1], radius);
    ocean.addColorStop(0, "#2d4c63");
    ocean.addColorStop(0.68, "#192f48");
    ocean.addColorStop(1, "#12233b");
    context.beginPath();
    path(globeSurface);
    context.fillStyle = ocean;
    context.fill();

    context.beginPath();
    path(land);
    context.fillStyle = "#466276";
    context.fill();
    stroke(graticule, "#a9bed331", 0.6);
    stroke(land, "#adc5d15c", 0.65);
    stroke(borders, "#182e445c", 0.65);
    stroke(globeSurface, "#94b7d6", 0.9);

    const visibleCenter = projection.invert(center);
    for (const [code, { button, point }] of markers) {
      const visible = geoDistance(visibleCenter, point) < Math.PI / 2 - 0.025;
      button.hidden = !visible;
      button.setAttribute("aria-pressed", String(code === selected));
      if (visible) {
        const [x, y] = projection(point);
        button.style.left = x + "px";
        button.style.top = y + "px";
      }
    }
  }

  function queueDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function rotate(longitude, latitude = 0) {
    rotation[0] = (rotation[0] + longitude) % 360;
    rotation[1] = clamp(rotation[1] + latitude, -80, 80);
    queueDraw();
  }

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, eventOptions);
  canvas.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    rotate((event.clientX - drag.x) * 0.52, -(event.clientY - drag.y) * 0.52);
    drag.x = event.clientX;
    drag.y = event.clientY;
  }, eventOptions);
  canvas.addEventListener("lostpointercapture", () => { drag = null; }, eventOptions);
  const directions = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
  canvas.addEventListener("keydown", event => {
    if (!Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    rotate(...directions[event.key]);
  }, eventOptions);
  stage.querySelector("[data-globe-west]").addEventListener("click", () => rotate(32), eventOptions);
  stage.querySelector("[data-globe-east]").addEventListener("click", () => rotate(-32), eventOptions);
  stage.querySelector("[data-globe-reset]").addEventListener("click", () => {
    rotation = initialRotation.slice();
    queueDraw();
  }, eventOptions);

  const observer = new ResizeObserver(queueDraw);
  observer.observe(stage);
  draw();

  return {
    select(code, center) {
      const marker = markers.get(code);
      if (!marker) return;
      selected = code;
      if (center) rotation = [-marker.point[0], -marker.point[1], 0];
      queueDraw();
    },
    destroy() {
      listeners.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
