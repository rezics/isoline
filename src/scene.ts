import * as T from "three";
import {
	blockMidpoint,
	blockHeight,
	blockMaterial,
	blockGeometry,
	blockState,
	blockLabels,
	placeBlocks,
} from "./blocks";
import { ease, intervalCells } from "./replay";
import { baseShader, opening, reliefTransform, terrainIntroMs, unfold } from "./surface";
import { comparisonStops, cellPaint, hatch, levels, levelFor, spectrum } from "./palette";
import { inventory } from "./presentation";
import {
	containingCell,
	interpolate,
	lattice,
	sameLayout,
	regions,
	type Region,
	type Lattice,
} from "./relief";
import type { Cell, Frame } from "./terrain";

const W = 18,
	D = 7.6,
	H = 4.45;
const home = { yaw: -0.056, pitch: 0.95, zoom: 1, panX: 0, panY: 0 };
const clamp = T.MathUtils.clamp;
const centerX = (c: Cell) => (c.x + c.w / 2 - 0.5) * W;
const centerZ = (c: Cell) => (c.y + c.h / 2 - 0.5) * D;
const fontFamily = '"Manrope Variable","Noto Sans CJK SC",sans-serif';

const vertexShader = `
#ifdef TERRAIN
attribute float movement;
varying float change;
#endif
varying vec3 world;
varying vec3 slope;
void main(){
  #ifdef TERRAIN
  change=movement;
  #endif
  world=position;
  slope=normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader = `
varying float change;
varying vec3 world;
varying vec3 slope;
uniform bool contours;
uniform bool strict;
uniform float reference;
uniform sampler2D coverage;
uniform sampler2D pendingMask;
uniform float phase;
uniform vec3 pigments[6];
uniform bool paired;
uniform vec3 comparison[3];
uniform float reveal;
float meshLine(vec2 uv){
  vec2 d=abs(fract(uv-.5)-.5)/max(fwidth(uv),vec2(.00001));
  return 1.-smoothstep(.0,.74,min(d.x,d.y));
}
void main(){
  vec2 uv=world.xz/vec2(${W.toFixed(2)},${D.toFixed(2)})+.5;
  vec2 mask=vec2(uv.x,1.-uv.y);
  float lod=strict||contours?0.:4.4;
  float oldMask=textureLod(coverage,mask,lod).r;
  float nextMask=textureLod(pendingMask,mask,lod).r;
  float oldSupport=textureLod(coverage,mask,5.85).r;
  float nextSupport=textureLod(pendingMask,mask,5.85).r;
  float known=mix(oldMask,nextMask,phase);
  float support=mix(oldSupport,nextSupport,phase);
  float r=world.y/${H.toFixed(2)};
  vec3 ink=pigments[0];
  ${levels}
  if(paired){
    float tone=sqrt(min(1.,abs(2.*r-1.)/.75));
    ink=mix(comparison[1],r>.5?comparison[2]:comparison[0],tone);
  }
  vec3 n=normalize(slope);
  float light=dot(n,normalize(vec3(-.66,1.,.39)));
  ink*=contours?.95+.09*light:.77+.31*light;
  float grid=meshLine(uv*vec2(50.,32.));
  if(!contours) ink=mix(ink,vec3(.13,.21,.20),grid*(paired?.13:.19));
  float d=max(fwidth(r),.00001);
  float bands=contours?15.:14.;
  float isoline=abs(fract(r*bands-.5)-.5)/(d*bands);
  float level=1.-smoothstep(.0,1.1,isoline);
  if(d>.00002){
    ink=mix(ink,contours?vec3(.22,.29,.27):vec3(1.,.98,.91),level*(contours?.55:.79));
    if(reference>=0.) ink=mix(ink,vec3(.16,.22,.2),.86*(1.-smoothstep(.0,1.35,abs(r-reference)/d)));
  }
  // A second, coarser footprint lets neighboring slopes join while fading
  // out over large holes. Discard invisible faces before they write depth.
  float alpha=strict?mix(step(.5,oldMask),step(.5,nextMask),phase)
                    :mix(.34*smoothstep(.02,.38,support),1.,known);
  ${unfold}
  if(alpha<.01) discard;
  ink=mix(mix(ink,vec3(.83,.82,.78),.48),ink,known);
  gl_FragColor=vec4(ink,alpha);
}`;

function newTexture(width: number, height: number) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d")!;
	return { ctx, texture: new T.CanvasTexture(canvas) };
}
type SurfaceTexture = ReturnType<typeof newTexture>;

function drawCoverage(frame: Frame, coverage: SurfaceTexture) {
	const { ctx } = coverage;
	const { width, height } = ctx.canvas;
	ctx.fillStyle = "black";
	ctx.fillRect(0, 0, width, height);
	ctx.fillStyle = "white";
	for (const c of frame.cells) {
		if (c.value === null || c.status === "unknown" || (frame.strict && c.status === "estimated"))
			continue;
		// Snap shared edges once to avoid bleeding into a missing neighbor.
		const l = Math.round(c.x * width),
			t = Math.round(c.y * height);
		ctx.fillRect(l, t, Math.round((c.x + c.w) * width) - l, Math.round((c.y + c.h) * height) - t);
	}
	coverage.texture.needsUpdate = true;
}

function drawBase(frame: Frame, board: SurfaceTexture, areas: Region[]) {
	const { ctx } = board;
	const { width, height } = ctx.canvas;
	ctx.fillStyle = "#fcfbf6";
	ctx.fillRect(0, 0, width, height);
	const stroke = frame.cells.length < 70 ? 2 : 1;
	ctx.lineWidth = 1.65;
	ctx.strokeStyle = hatch;
	// The neutral slots stay visible below missing and arriving blocks.
	for (const c of frame.cells) {
		const x = c.x * width,
			y = c.y * height,
			w = c.w * width,
			h = c.h * height;
		const value =
			frame.mode !== "contours" ||
			c.status === "unknown" ||
			(frame.strict && c.status === "estimated")
				? null
				: c.value;
		const inset = Math.min(w / 8, h / 8, stroke * 0.5);
		ctx.fillStyle = cellPaint(value, c.status, frame.delta, !!c.pair).fill;
		ctx.fillRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset);
		if (value !== null && c.status === "estimated") {
			ctx.save();
			ctx.beginPath();
			ctx.rect(x, y, w, h);
			ctx.clip();
			ctx.globalAlpha = 0.37;
			ctx.beginPath();
			for (let i = -h; i < w; i += 13) {
				ctx.moveTo(x + i, y + h);
				ctx.lineTo(x + i + h, y);
			}
			ctx.stroke();
			ctx.restore();
		}
	}
	for (const region of areas) {
		ctx.lineWidth = 2.8;
		ctx.strokeStyle = "#fffdf6";
		ctx.strokeRect(region.x * width, region.y * height, region.w * width, region.h * height);
	}
	board.texture.needsUpdate = true;
}

export type MapControls = {
	readonly introMs: number;
	reset: () => void;
	zoom: (factor: number) => void;
	focus: (index: number) => void;
	update: (frame: Frame) => void;
	preview: (target: Cell[] | null, part: number, previous?: Cell[]) => void;
	snapshot: (width: number, height: number, pixelRatio: number) => HTMLCanvasElement;
	dispose: () => void;
};
export function createMap(
	canvas: HTMLCanvasElement,
	overlay: HTMLCanvasElement,
	initial: Frame,
	onSelect: (i: number) => void,
): MapControls {
	const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
	const ctx = overlay.getContext("2d")!;
	const scene = new T.Scene();
	const perspective = new T.PerspectiveCamera(20, 1, 0.1, 150);
	const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 150);
	let camera: T.PerspectiveCamera | T.OrthographicCamera = perspective;
	let frame = initial,
		width = 0,
		height = 0;
	const view = { ...home };
	let hover = -1;
	let capturing = false;
	const board = newTexture(2048, 1024);
	const coverage = newTexture(1024, 512);
	board.texture.colorSpace = T.SRGBColorSpace;
	board.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
	coverage.texture.generateMipmaps = true;
	coverage.texture.minFilter = T.LinearMipmapLinearFilter;
	// Upload only the endpoints of an interval. The GPU mixes the printed
	// base and evidence mask without rasterizing either texture on each tick.
	const pendingBoard = { value: board.texture };
	const phase = { value: 0 };
	const reveal = { value: 1 };
	let priorMask: SurfaceTexture | undefined;
	let followingBoard: SurfaceTexture | undefined;
	const base = new T.Mesh(
		new T.PlaneGeometry(W, D).rotateX(-Math.PI / 2),
		new T.ShaderMaterial({
			uniforms: { board: { value: board.texture }, pendingBoard, phase },
			vertexShader: `varying vec2 coord;
				void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
			fragmentShader: baseShader,
		}),
	);
	scene.add(base);
	const uniforms = {
		paired: { value: false },
		comparison: {
			value: comparisonStops.map((rgb) => new T.Vector3().fromArray(rgb).multiplyScalar(1 / 255)),
		},
		contours: { value: false },
		strict: { value: false },
		reference: { value: -1 },
		coverage: { value: coverage.texture },
		pendingMask: { value: coverage.texture },
		phase,
		reveal,
		pigments: {
			value: spectrum.map((rgb) => new T.Vector3().fromArray(rgb).multiplyScalar(1 / 255)),
		},
	};
	const surfaceMesh = new T.Mesh(
		new T.BufferGeometry(),
		new T.ShaderMaterial({
			defines: { TERRAIN: 1 },
			vertexShader,
			fragmentShader,
			uniforms,
			transparent: true,
			side: T.DoubleSide,
			forceSinglePass: true,
		}),
	);
	surfaceMesh.renderOrder = 1;
	const upper = new T.Group();
	upper.add(surfaceMesh);
	scene.add(upper);
	const pedestal = new T.Mesh(
		new T.BoxGeometry(W, 0.33, D),
		new T.ShaderMaterial({
			vertexShader,
			fragmentShader: `
      varying vec3 world;
      varying vec3 slope;
      void main(){
        float top=smoothstep(-.165,.165,world.y);
        vec3 body=mix(vec3(.098,.154,.157),vec3(.31,.391,.391),top);
        body*=.80+.2*abs(slope.z);
        body=mix(body,vec3(.89,.90,.82),smoothstep(.132,.15,world.y));
        body+=.045*(1.-smoothstep(.0,.025,abs(world.y-.013)));
        if(abs(world.y+.09)<.009)body*=.66;
        gl_FragColor=vec4(body,1.);
      }`,
		}),
	);
	pedestal.position.y = -0.17;
	scene.add(pedestal);
	// Project a soft contact shadow with the plinth so it follows the orbit.
	const shadow = new T.Mesh(
		new T.PlaneGeometry(W + 4, D + 4).rotateX(-Math.PI / 2),
		new T.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			vertexShader,
			fragmentShader: `
    varying vec3 world;
    void main(){
      vec2 delta=max(abs(world.xz)-vec2(8.75,3.54),0.);
      gl_FragColor=vec4(.08,.145,.125,.21*exp(-dot(delta,delta)*1.9));
    }`,
		}),
	);
	shadow.position.set(0.13, -0.41, 0.14);
	scene.add(shadow);
	function lines(coords: number[], color: number, opacity: number) {
		const geometry = new T.BufferGeometry();
		geometry.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
		return new T.LineSegments(
			geometry,
			new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
		);
	}
	const plane = new T.Mesh(
		new T.PlaneGeometry(W + 0.72, D + 0.7).rotateX(-Math.PI / 2),
		new T.MeshBasicMaterial({
			color: 0x7e9998,
			opacity: 0.135,
			transparent: true,
			depthWrite: false,
			side: T.DoubleSide,
		}),
	);
	const gridLines: number[] = [],
		guideLines: number[] = [];
	const right = W / 2 + 0.36,
		bottom = D / 2 + 0.35;
	for (let i = 0; i <= 20; i++) {
		const x = (i / 10 - 1) * right,
			z = (i / 10 - 1) * bottom;
		gridLines.push(x, 0, -bottom, x, 0, bottom, -right, 0, z, right, 0, z);
	}
	for (const x of [-W / 2, W / 2])
		for (const z of [-D / 2, D / 2]) guideLines.push(x, 0, z, x, 1, z);
	const edge = [-right, 0, -bottom, right, 0, -bottom, right, 0, bottom, -right, 0, bottom];
	const outline = new T.LineLoop(
		new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(edge, 3)),
		new T.LineBasicMaterial({
			color: 0x445c5e,
			transparent: true,
			opacity: 0.82,
			depthWrite: false,
		}),
	);
	const grid = lines(gridLines, 0x5d706f, 0.28);
	plane.add(grid, outline);
	plane.renderOrder = 2;
	const guides = lines(guideLines, 0x636f68, 0.29);
	upper.add(plane);
	guides.frustumCulled = false;
	scene.add(guides);
	const cubeMaterial = blockMaterial();
	let columns = new T.InstancedMesh(
		blockGeometry(initial.cells.length),
		cubeMaterial,
		Math.max(1, initial.cells.length),
	);
	const indices: number[] = [],
		heights: number[] = [],
		fills: number[] = [];
	let blocks: ReturnType<typeof blockState> = [];
	scene.add(columns);
	const blocksOnly = () => frame.mode === "columns" || frame.baseOnly;
	const overhead = () => frame.overhead;
	const useContours = () => frame.mode === "contours";
	const layered = () => frame.mode === "terrain" && !frame.baseOnly;
	// Fit the stack on wide screens with a lower camera angle. Keep both
	// layers on the same projection, independent of the slider positions.
	const displayPitch = () =>
		layered() && !overhead()
			? Math.atan(Math.tan(view.pitch) * clamp((0.49 * height) / width, 0.2, 0.66))
			: view.pitch;
	const heightFor = (value: number) => levelFor(value, frame.delta) * H;
	// The two views share one orthographic board. Lift only the surface, never
	// rescale individual blocks to make room for the second layer.
	const gap = () => (layered() ? blockHeight : useContours() ? 0.02 : 0);
	let reliefScale = 1;
	function positionSurface(progress: number) {
		reveal.value = progress;
		const baseline = frame.reference ?? (frame.delta ? 0 : 0.5);
		const pose = reliefTransform(progress, heightFor(baseline), reliefScale, gap());
		surfaceMesh.scale.y = pose.scale;
		surfaceMesh.position.y = pose.offset;
	}
	function positionReference(value: number | null, opacity = 1) {
		const show = value !== null && frame.plane && layered();
		uniforms.reference.value = show ? levelFor(value, frame.delta) : -1;
		plane.position.y = gap() + heightFor(value ?? 0) * reliefScale;

		guides.material.opacity = 0.29 * opacity;
		plane.material.opacity = 0.135 * opacity;
		grid.material.opacity = 0.28 * opacity;
		outline.material.opacity = 0.82 * opacity;
	}
	const active = (c: Cell) =>
		c.value !== null && c.status !== "unknown" && !(frame.strict && c.status === "estimated");
	function updateColumns() {
		if (columns.instanceMatrix.count < frame.cells.length) {
			scene.remove(columns);
			columns.geometry.dispose();
			columns.dispose();
			columns = new T.InstancedMesh(
				blockGeometry(frame.cells.length),
				cubeMaterial,
				frame.cells.length,
			);
			scene.add(columns);
		}

		blocks = blockState(frame, frame.cells);
		placeBlocks(columns, frame.cells, W, D, indices, heights, blocks, blocks, 1, undefined, fills);
		columns.visible = true;
	}
	let mesh: Lattice | undefined;
	let areas: Region[] = [];
	function prepareMesh() {
		const dense = frame.cells.length > 400;
		mesh = lattice(frame.cells, dense ? 214 : 165, dense ? 135 : 101);
		const vertices = new Float32Array(mesh.u.length * 3);
		for (let i = 0; i < mesh.u.length; i++) {
			vertices[3 * i] = (mesh.u[i]! - 0.5) * W;
			vertices[3 * i + 2] = (mesh.v[i]! - 0.5) * D;
		}
		surfaceMesh.geometry.dispose();
		const geometry = new T.BufferGeometry();
		geometry.setIndex(mesh.indices);
		geometry.setAttribute(
			"position",
			new T.BufferAttribute(vertices, 3).setUsage(T.DynamicDrawUsage),
		);
		geometry.setAttribute("movement", new T.BufferAttribute(new Float32Array(mesh.u.length), 1));
		surfaceMesh.geometry = geometry;
	}
	const ray = new T.Raycaster();
	const scratch = new T.Vector3();
	function project(x: number, y: number, z: number, onSurface = false) {
		scratch.set(x, y, z);
		if (onSurface) scratch.add(upper.position);
		scratch.multiply(scene.scale).project(camera);
		return [((scratch.x + 1) * width) / 2, ((1 - scratch.y) * height) / 2] as const;
	}
	function tileHeight(i: number) {
		return columns.visible ? (heights[i] ?? 0) : 0;
	}
	function tileAnchor(i: number) {
		const c = frame.cells[i]!;
		return project(centerX(c), tileHeight(i), centerZ(c));
	}
	function anchor(i: number) {
		const c = frame.cells[i]!;
		if (!surfaceMesh.visible || !mesh || !active(c)) return tileAnchor(i);
		const y = surfaceMesh.geometry.getAttribute("position").getY(mesh.first + i);
		return project(centerX(c), y * surfaceMesh.scale.y + surfaceMesh.position.y, centerZ(c), true);
	}
	type Box = { x: number; y: number; w: number; h: number };
	const placed: Box[] = [];
	function available(b: Box, pad = 3) {
		return (
			b.x > 2 &&
			b.y > 2 &&
			b.x + b.w < width - 2 &&
			b.y + b.h < height - 2 &&
			!placed.some(
				(p) =>
					p.x + p.w + pad > b.x &&
					p.y + p.h + pad > b.y &&
					b.x + b.w + pad > p.x &&
					b.y + b.h + pad > p.y,
			)
		);
	}
	function line(x: number, y: number, dx: number, dy: number, color: string) {
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(dx, dy);
		ctx.strokeStyle = color;
		ctx.stroke();
	}
	function pin(x: number, y: number, r = 4) {
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fillStyle = "#2e3e41";
		ctx.fill();
		ctx.strokeStyle = "#fffdf9";
		ctx.lineWidth = 1.55;
		ctx.stroke();
		ctx.lineWidth = 1;
	}
	function fit(text: string, w: number) {
		if (ctx.measureText(text).width <= w) return text;
		const chars = Array.from(text);
		let lo = 0,
			hi = chars.length;
		while (hi > lo + 1) {
			const m = (lo + hi) >> 1;
			if (ctx.measureText(chars.slice(0, m).join("") + "…").width > w) hi = m;
			else lo = m;
		}
		return chars.slice(0, lo).join("").trimEnd() + "…";
	}
	function readout(c: Cell) {
		if (!active(c)) return "—";
		return c.status === "estimated" && !/^[≈~]/.test(c.display) ? "≈" + c.display : c.display;
	}
	function label(i: number, highlight: boolean, low = false) {
		const c = frame.cells[i]!;
		if (!highlight && layered() && !(fills[i]! > 0.6)) return false;
		const [x, y] = anchor(i);
		if (x < 0 || y < 0 || x > width || y > height) return false;
		const font = capturing ? 14 : width < 650 ? 11 : 12.5;
		ctx.font = "650 " + font + "px " + fontFamily;
		const value = readout(c);
		const vw = ctx.measureText(value).width;
		const name = fit(c.name, Math.min(highlight ? 350 : 147, width - 52 - vw));
		const nw = ctx.measureText(name).width,
			w = nw + vw + 30;
		const side = x < width * 0.5 ? -1 : 1;
		const margin = capturing ? 24 : width > 980 ? 76 : width > 760 ? 62 : 5;
		const lx = (offset: number) =>
			clamp(x + offset - (offset > 0 ? 0 : offset === 0 ? w / 2 : w), margin, width - w - margin);
		const candidates = (highlight || width < 560 ? [0] : [26 * side, -26 * side, 0]).map(
			(offset) => ({
				x: lx(offset),
				y: clamp(y - (width < 560 ? 50 : 62), width > 760 ? 46 : 7, height - 34),
				w,
				h: 30,
			}),
		);
		if (low && frame.separation >= 0.8) {
			const compact = width < 580;
			candidates.unshift({
				x: lx(24 * (compact ? -side : side)),
				y: y + (compact ? -10 : 15),
				w,
				h: 30,
			});
		}
		if (highlight && y < candidates[0]!.y + 38) candidates[0]!.y = y + 20;
		const box = highlight
			? candidates[0]
			: candidates.find(
					(b) =>
						available(b, 11) &&
						(b.y > y + 6 || b.y + b.h < y - 6 || b.x > x + 6 || b.x + b.w < x - 6),
				);
		if (!box) return false;
		const cy = box.y + 15;
		placed.push(box);
		placed.push({ x: x - 4, y: y - 4, w: 8, h: 8 });
		line(x, y, clamp(x, box.x + 12, box.x + w - 12), cy, "#435250");
		pin(x, y);
		ctx.beginPath();
		ctx.roundRect(box.x, box.y, w, 30, 3);
		ctx.shadowColor = "rgba(13,61,79,.18)";
		ctx.shadowBlur = 9;
		ctx.shadowOffsetY = 2;
		ctx.fillStyle = highlight ? "#263836" : "rgba(255,255,255,.97)";
		ctx.fill();
		ctx.shadowBlur = 0;
		ctx.shadowOffsetY = 0;
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		ctx.fillStyle = highlight ? "#fff" : "#263836";
		ctx.fillText(name, box.x + 10, cy);
		ctx.fillStyle = highlight
			? "#f9cd9e"
			: c.value! < (frame.reference ?? 0.5)
				? "#306960"
				: "#9b421d";
		ctx.fillText(value, box.x + 19 + nw, cy);
		return true;
	}
	function marker(i: number) {
		const c = frame.cells[i]!;
		const [x, y] = tileAnchor(i);
		const [u, v] = anchor(i);
		if (surfaceMesh.visible && !useContours() && active(c)) {
			ctx.setLineDash([3, 4]);
			line(u, v, x, y, "#34454c");
			ctx.setLineDash([]);
			pin(x, y, 3.5);
		}
		const topHeight = tileHeight(i);
		ctx.beginPath();
		const left = (c.x - 0.5) * W,
			top = (c.y - 0.5) * D;
		for (const [a, b] of [
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1],
		] as const)
			ctx.lineTo(...project(left + a * c.w * W, topHeight, top + b * c.h * D));
		ctx.closePath();
		ctx.lineWidth = 3;
		ctx.strokeStyle = "#ffffffe0";
		ctx.stroke();
		ctx.lineWidth = 1.5;
		ctx.strokeStyle = "#263836";
		ctx.stroke();
		ctx.lineWidth = 1;
		label(i, true);
	}
	// Screen-space labels stay sharp at high zoom. Very small rectangles simply
	// expose their names on hover, touch or keyboard-driven focus.
	function topLabels(selected: number) {
		const angle = displayPitch();
		if (angle < 0.22) return;
		const contour = useContours();
		const pitch = Math.sin(angle);
		const unit = (height * view.zoom) / span;
		// Text is painted on top of WebGL. When the layers overlap, reserve
		// the projected footprint of the relief before labeling the blocks.
		const [cx, cy] = project(0, gap(), 0, true);
		const cos = Math.abs(Math.cos(view.yaw));
		const sin = Math.abs(Math.sin(view.yaw));
		const depth = D * scene.scale.z;
		const halfWidth = ((W * cos + depth * sin) * unit) / 2;
		const front = cy + ((W * sin + depth * cos) * pitch * unit) / 2;
		const obscured = (x: number, y: number, w: number, h: number) =>
			layered() && surfaceMesh.visible && y - h / 2 < front && Math.abs(x - cx) < halfWidth + w / 2;
		const overview =
			areas.length > 0 &&
			(angle < 0.24 ||
				(W * unit) / Math.sqrt(frame.cells.length) < (contour ? 91 : 38) ||
				(!contour && (D * scene.scale.z * unit * pitch) / Math.sqrt(frame.cells.length) < 18));
		if (!contour && !overview) {
			blockLabels(
				ctx,
				frame,
				heights,
				fills,
				tileAnchor,
				width,
				height,
				{ pitch: angle, yaw: view.yaw },
				W * unit,
				D * scene.scale.z * unit,
				scene.scale.y * unit,
				fontFamily,
				selected,
				obscured,
			);
			return;
		}
		const font = width < 650 ? 10 : overview ? 13 : 11.5;
		ctx.font = "650 " + font + "px " + fontFamily;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		function stamp(text: string, x: number, y: number, box: Box) {
			ctx.fillStyle = "rgba(255,254,247,.89)";
			ctx.beginPath();
			ctx.roundRect(box.x, box.y, box.w, box.h, 3);
			ctx.fill();
			ctx.fillStyle = "#263936";
			ctx.fillText(text, x, y);
		}
		if (overview) {
			for (const area of areas) {
				let sum = 0,
					count = 0;
				if (columns.visible) {
					for (let i = 0; i < frame.cells.length; i++) {
						const c = frame.cells[i]!;
						if (c.group !== area.name || !active(c) || !(fills[i]! > 0.55)) continue;
						sum += tileHeight(i);
						count++;
					}
					if (!count) continue;
				}
				const room = area.w * W * unit - (width < 590 ? 0 : 8);
				const roomY = area.h * D * unit * scene.scale.z * pitch;
				if (room < 40 || roomY < font * 1.85) continue;
				const [x, y] = project(
					(area.x + area.w / 2 - 0.5) * W,
					count ? sum / count : 0,
					(area.y + area.h / 2 - 0.5) * D,
				);
				const msg = fit(area.name, room);
				if (!contour && msg.length < 3 && msg !== area.name) continue;
				const w = ctx.measureText(msg).width + 10,
					h = font + 8;
				if (obscured(x, y, w, h)) continue;
				const box = { x: x - w / 2, y: y - h / 2, w, h };
				if (!available(box)) continue;
				placed.push(box);
				stamp(msg, x, y, box);
			}
			return;
		}
		for (let i = 0; i < frame.cells.length; i++) {
			const c = frame.cells[i]!;
			if (i === selected || !active(c)) continue;
			const [x, y] = anchor(i);
			if (x < 0 || x > width || y < 0 || y > height) continue;
			const spanX = c.w * W * unit;
			const spanY = c.h * D * scene.scale.z * unit * pitch;
			if (spanX < 44 || spanY < 14 || (contour && (spanX < 98 || spanY < 40))) continue;
			const room = Math.min(spanX * 0.84, 260);
			const value = readout(c);

			const showScore = spanY > font * 3.35;
			const lines: string[] = [];
			const firstLine = fit(c.name, room);
			{
				const split = firstLine.lastIndexOf(" ");
				const end =
					split > 2
						? split
						: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(firstLine)
							? firstLine.length - 1
							: 0;
				if (firstLine !== c.name && end && spanY > font * (showScore ? 4.85 : 3.1))
					lines.push(c.name.slice(0, end), fit(c.name.slice(end).trimStart(), room));
				else lines.push(firstLine);
			}
			if (!showScore && firstLine.endsWith("…") && firstLine.length < 5 && lines.length === 1)
				continue;
			const boxW =
				Math.max(
					...lines.map((line) => ctx.measureText(line).width),
					showScore ? ctx.measureText(value).width + 8 : 0,
				) + 8;
			const lineH = font * 1.23;
			const boxH = lineH * (lines.length + Number(showScore)) + 4;
			const box = { x: x - boxW / 2, y: y - boxH / 2, w: boxW, h: boxH };
			if (!available(box, contour ? 18 : 2)) continue;
			placed.push(box);
			ctx.fillStyle = "rgba(255,254,247,.84)";
			ctx.beginPath();
			ctx.roundRect(box.x, box.y, box.w, box.h, 2);
			ctx.fill();
			ctx.fillStyle = "#213436";

			let yy = box.y + lineH / 2 + 2;
			for (const line of lines) {
				ctx.fillText(line, x, yy);
				yy += lineH;
			}
			if (showScore) {
				ctx.font = "760 " + (font + 1) + "px " + fontFamily;
				ctx.fillText(value, x, yy, room);
				ctx.font = "650 " + font + "px " + fontFamily;
			}
		}
	}
	function referenceLabel() {
		if (
			!plane.visible ||
			!frame.referenceLabel ||
			view.zoom > 1.2 ||
			Math.abs(view.yaw - home.yaw) > 0.43
		)
			return;
		const [x, y] = project(right, plane.position.y, bottom, true);
		ctx.textAlign = "right";
		ctx.textBaseline = "middle";
		ctx.font = (capturing ? "670 14px " : width < 590 ? "650 11px " : "650 12px ") + fontFamily;
		const message = fit(frame.referenceLabel, Math.min(width * 0.5, 235));
		const w = ctx.measureText(message).width + 13;
		const inset = width < 590 ? 12 : 78;
		const box = { x: clamp(x + 4 - w, 7, width - inset - w), y: y + 22, w, h: 24 };
		if (!available(box)) return;
		placed.push(box);
		line(x, y, box.x + w - 5, box.y, "#536561");
		ctx.fillStyle = "#fafaf6";
		ctx.beginPath();
		ctx.roundRect(box.x, box.y, w, 24, 4);
		ctx.fill();
		ctx.fillStyle = "#3b5350";
		ctx.fillText(message, box.x + w - 6, box.y + 12);
	}
	// A single arrival can be hard to spot on a large atlas. Use the empty
	// margin beside that batch, never the map itself, for its record date.
	let batch: { x: number; z: number; title: string; counts: string; alpha: number } | undefined;
	function updateBatch(cells: Cell[]) {
		const label = frame.arrivalLabel;
		if (!label || !cells.length || !frame.playing || !blocksOnly()) return;
		const first = cells[0]!;
		const measured = cells.filter((c) => c.status === "measured").length;
		const estimated = cells.length - measured;
		batch = {
			x: cells.reduce((n, c) => n + centerX(c), 0) / cells.length,
			z: cells.reduce((n, c) => n + centerZ(c), 0) / cells.length,
			title:
				cells.length === 1
					? first.name
					: cells.every((c) => c.group === first.group)
						? first.group
						: "",
			counts: [
				measured ? label.measured + " +" + measured : "",
				estimated ? label.estimated + " +" + estimated : "",
			]
				.filter(Boolean)
				.join("  ·  "),
			alpha: 0,
		};
	}
	function arrivalLabel() {
		if (
			!batch ||
			!frame.arrivalLabel ||
			!batch.alpha ||
			capturing ||
			view.zoom !== 1 ||
			view.panX ||
			view.panY ||
			Math.abs(view.yaw) > 0.08
		)
			return;
		const left = batch.x < 0;
		const edge = project(left ? -W / 2 : W / 2, 0, batch.z)[0];
		const room = (left ? edge - 46 : width - edge - 90) - 56;
		if (room < 112) return;
		const y = clamp(project(batch.x, 1.2, batch.z)[1], 62, height - 62);
		const sign = left ? -1 : 1;
		const x = edge + 56 * sign;
		ctx.save();
		ctx.globalAlpha = batch.alpha;
		ctx.textAlign = left ? "right" : "left";
		ctx.textBaseline = "middle";
		line(edge + 13 * sign, y, edge + 44 * sign, y, "#637773");
		pin(edge + 13 * sign, y, 3.5);
		ctx.font = "620 12px " + fontFamily;
		ctx.fillStyle = "#576f69";
		ctx.fillText(frame.arrivalLabel.date.replaceAll("-", "."), x, y - (batch.title ? 22 : 18));
		ctx.font = "750 16px " + fontFamily;
		ctx.fillStyle = "#1a3533";
		if (batch.title) ctx.fillText(fit(batch.title, room), x, y);
		ctx.font = "720 14px " + fontFamily;
		ctx.fillStyle = "#18685d";
		ctx.fillText(fit(batch.counts, room), x, y + (batch.title ? 23 : 5));
		ctx.restore();
	}
	let peaks: number[] = [];
	function annotate() {
		ctx.clearRect(0, 0, width, height);
		placed.length = 0;
		const selected = hover !== -1 ? hover : (frame.selected ?? -1);
		ctx.globalAlpha = 1;
		topLabels(selected);
		if (selected >= 0 && frame.cells[selected]) marker(selected);
		else if (blocksOnly()) arrivalLabel();
		if (layered()) {
			ctx.globalAlpha = ease((reveal.value - 0.6) / 0.38);
			if (ctx.globalAlpha > 0) {
				referenceLabel();
				peakLabels(selected);
			}
			ctx.globalAlpha = 1;
		}
	}
	function peakLabels(selected: number) {
		if (
			selected >= 0 ||
			!surfaceMesh.visible ||
			view.zoom > 1.3 ||
			Math.abs(view.yaw - home.yaw) > 0.45 ||
			Math.abs(view.pitch - home.pitch) > 0.25
		)
			return;
		const max = width < 590 ? 1 : height < 420 || width < 980 ? 2 : 3;
		const anchors: number[] = [];
		const shown = new Set<string>();
		const groups = new Set<string>();
		// Give both sides of the reference a callout, even if the low end
		// is estimated. Use distinct measured results for the other spots.
		const low = peaks.at(-1);
		const showLow =
			low != null &&
			!frame.delta &&
			frame.reference !== null &&
			frame.cells[low]!.value! < frame.reference &&
			frame.cells[peaks[0]!]!.value! > frame.reference;
		highlights: for (let pass = 0; pass < 3; pass++)
			for (const i of peaks) {
				const c = frame.cells[i]!;
				if (
					(pass === 0 && (c.status !== "measured" || groups.has(c.group))) ||
					(pass < 2 && shown.has(c.display))
				)
					continue;
				const [x] = anchor(i);
				if (anchors.some((p) => Math.abs(p - x) < Math.min(width / 7, 145))) continue;
				if (label(i, false)) {
					anchors.push(x);
					shown.add(c.display);
					groups.add(c.group);
					if (
						anchors.length === 1 &&
						(max > 1 || height > 350) &&
						showLow &&
						low !== i &&
						label(low, false, true)
					) {
						anchors.push(anchor(low)[0]);
						shown.add(frame.cells[low]!.display);
						groups.add(frame.cells[low]!.group);
					}
				}
				if (anchors.length >= max) break highlights;
			}
	}
	let span = 1;
	function resetView() {
		Object.assign(view, home);
		if (useContours() || overhead()) {
			view.yaw = 0;
			view.pitch = Math.PI / 2 - 0.00001;
		}
		hover = -1;
	}
	function draw() {
		if (!width || !height) return;
		const { yaw } = view;
		const pitch = displayPitch();
		const aspect = height / width;
		const tall = clamp(aspect, 0.5, 1.35);
		const single = useContours();

		const room =
			width -
			(capturing ? 48 : width < 761 ? 28 : width < 1120 ? 130 : Math.max(158, width * 0.119));
		// Fit both the face and its edge in the viewport. The same proportions
		// apply on every date, including the first sparse frame.
		// Keep the poster proportions in a wide window. A narrow screen
		// can deepen the board as far as a square without stretching it more.
		const depthScale = clamp(
			((height * 0.95 * W) / room - (overhead() ? 0 : 1.55)) / (D * (overhead() ? 1 : 0.88)),
			W / (clamp(1.39 + (590 - height) * 0.0014, 1.39, 1.65) * D),
			W / D,
		);
		const across = W * Math.abs(Math.cos(yaw)) + D * depthScale * Math.abs(Math.sin(yaw));
		const depth = W * Math.abs(Math.sin(yaw)) + D * depthScale * Math.abs(Math.cos(yaw));
		const distance = 52;
		let side = 0,
			rise = 0;
		upper.position.set(0, 0, 0);
		let focus: number;
		if (!single) {
			scene.scale.set(1, width < 761 ? 1.06 : 0.77, depthScale);
			const dy = Math.cos(pitch) * scene.scale.y;
			const footprint = depth * Math.sin(pitch);
			// Translate the upper group in the camera plane. This also works
			// looking straight down, with no division by cos(pitch).
			if (layered()) {
				side = (across * frame.offset) / 100;
				// The relief already sits above the blocks in world space.
				// Account for that lift when spacing their projected faces.
				rise = Math.max(0.8, footprint + 0.95 - 2.2 * dy) * frame.separation;
				const offset = upper.position;
				offset
					.set(
						side * Math.cos(yaw) - rise * Math.sin(yaw) * Math.sin(pitch),
						rise * Math.cos(pitch),
						-side * Math.sin(yaw) - rise * Math.cos(yaw) * Math.sin(pitch),
					)
					.divide(scene.scale);
				const ends = guides.geometry.getAttribute("position");
				for (let i = 1; i < ends.count; i += 2)
					ends.setXYZ(
						i,
						ends.getX(i - 1) + offset.x,
						plane.position.y + offset.y,
						ends.getZ(i - 1) + offset.z,
					);
				ends.needsUpdate = true;
			}
			const top = layered() ? blockHeight + H * reliefScale : blockHeight;
			focus = ((top - 0.34) / 2) * scene.scale.y;
			span = Math.max(
				(footprint + (top + 0.34) * dy + rise) * 1.045,
				((across + Math.abs(side)) * height) / room,
			);
			camera = ortho;
			ortho.top = span / (2 * view.zoom);
			ortho.bottom = -ortho.top;
			ortho.right = (ortho.top * width) / height;
			ortho.left = -ortho.right;
		} else {
			scene.scale.set(1, 1 + (tall - 0.5) * 0.94, 1.36 + (tall - 0.5) * 0.62);
			focus = -0.17 * scene.scale.y;
			span = Math.max(
				D * scene.scale.z * 1.095,
				11.2,
				((width < 760 ? 23.7 : 24) * height) / width,
			);
			camera = perspective;
			perspective.aspect = width / height;
			perspective.fov = (2 * Math.atan(span / (2 * distance * view.zoom)) * 180) / Math.PI;
		}
		camera.position.set(
			distance * Math.cos(pitch) * Math.sin(yaw),
			focus + distance * Math.sin(pitch),
			distance * Math.cos(pitch) * Math.cos(yaw),
		);
		camera.lookAt(0, focus, 0);
		camera.translateX(side / 2);
		camera.translateY(rise / 2);
		if (view.panX || view.panY)
			camera.setViewOffset(width, height, -view.panX, -view.panY, width, height);
		else camera.clearViewOffset();
		camera.updateProjectionMatrix();
		renderer.render(scene, camera);
		annotate();
	}
	let transition = 0;
	let settle: (() => void) | undefined;
	let initialized = false;
	const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
	function moveSurface(
		values: Float32Array,
		animate: boolean,
		entering: boolean,
		keepBase: boolean,
	) {
		const pos = surfaceMesh.geometry.getAttribute("position");
		const previous = animate ? Float32Array.from(values, (_, i) => pos.getY(i)) : null;
		const start = performance.now();
		function tick(now = performance.now()) {
			const f = previous ? clamp((now - start) / 250, 0, 1) : 1;
			const eased = ease(f);
			for (let i = 0; i < pos.count; i++) {
				const target = heightFor(values[i]!);
				pos.setY(i, previous ? T.MathUtils.lerp(previous[i]!, target, eased) : target);
			}
			pos.needsUpdate = true;
			surfaceMesh.geometry.computeVertexNormals();
			surfaceMesh.geometry.computeBoundingSphere();
			if (entering) {
				enter(keepBase);
				return;
			}
			draw();
			if (f < 1) transition = requestAnimationFrame(tick);
			else settle = undefined;
		}
		// Export and programmatic focus must use the current date's target,
		// even when invoked partway through a playback transition.
		settle = () => {
			cancelAnimationFrame(transition);
			tick(start + 250);
		};
		tick();
	}
	// Presentation only. Frame.cells and all date queries stay at the last
	// observed endpoint. A pause, navigation or export settles to that endpoint.
	let animation: { target: Cell[] | null; paint: (part: number) => void } | undefined;
	function preparePreview(target: Cell[] | null, previous?: Cell[]) {
		const cells = frame.cells;
		const { start, added, end } = intervalCells(cells, target ?? cells, previous);
		const after = columns.visible && end !== cells ? blockState(frame, end) : blocks;
		if (start !== cells) updateBatch(cells.filter((_, i) => added[i]));
		function paintTiles(part: number) {
			if (batch) batch.alpha = ease(part / 0.14) * ease((1 - part) / 0.14);
			placeBlocks(
				columns,
				cells,
				W,
				D,
				indices,
				heights,
				target ? blocks : null,
				after,
				part,
				added,
				fills,
			);
		}
		if (blocksOnly()) return paintTiles;
		if (!target && layered()) {
			return (part: number) => {
				const shape = opening(part);
				paintTiles(shape.blocks);
				positionReference(frame.reference, shape.plane);
				positionSurface(shape.reveal);
			};
		}
		// Only the incoming footprints differ between the two masks.
		// The normal coverage texture already contains the selected day.
		const before = target ? start : cells.map((c) => ({ ...c, value: null }));
		if (before !== cells) {
			priorMask ??= newTexture(1024, 512);
			drawCoverage({ ...frame, cells: before }, priorMask);
			uniforms.coverage.value = priorMask.texture;
		}
		if (useContours()) {
			if (!followingBoard) {
				followingBoard = newTexture(2048, 1024);
				followingBoard.texture.colorSpace = T.SRGBColorSpace;
				followingBoard.texture.anisotropy = board.texture.anisotropy;
			}
			if (before !== cells) drawBase({ ...frame, cells: before }, board, areas);
			drawBase({ ...frame, cells: end }, followingBoard, areas);
			pendingBoard.value = followingBoard.texture;
		}
		const pos = surfaceMesh.geometry.getAttribute("position");
		const initial = mesh && start !== cells ? interpolate(mesh, start, frame.strict) : null;
		const final = mesh && end !== cells ? interpolate(mesh, end, frame.strict) : null;
		const current =
			initial || final ? Float32Array.from({ length: pos.count }, (_, i) => pos.getY(i)) : null;
		if (layered()) {
			// Brighten the contours of changing slopes only, once per interval.
			const movement = surfaceMesh.geometry.getAttribute("movement");
			for (let i = 0; i < movement.count; i++) {
				const diff = final && current ? Math.abs(heightFor(final[i]!) - current[i]!) / H : 0;
				movement.setX(i, diff);
			}
			movement.needsUpdate = true;
		}
		const mean = (set: Cell[]) =>
			frame.meanPlane && set !== cells ? inventory(set).cellMean : frame.reference;
		const fromMean = mean(start),
			toMean = mean(end);
		return (part: number) => {
			const t = ease(part);
			if (columns.visible) paintTiles(part);
			if (frame.meanPlane && fromMean != null && toMean != null && frame.reference !== null)
				positionReference(
					T.MathUtils.lerp(T.MathUtils.lerp(fromMean, frame.reference, t), toMean, t),
				);
			phase.value = t;
			if (current) {
				for (let i = 0; i < pos.count; i++) {
					const y = current[i]!;
					const a = initial ? T.MathUtils.lerp(heightFor(initial[i]!), y, t) : y;
					pos.setY(i, final ? T.MathUtils.lerp(a, heightFor(final[i]!), t) : a);
				}
				pos.needsUpdate = true;
				surfaceMesh.geometry.computeVertexNormals();
			}
		};
	}
	function preview(target: Cell[] | null, part: number, previous?: Cell[]) {
		if (!initialized || !frame.playing || !frame.smooth) return;
		if (!animation || animation.target !== target) {
			animation = { target, paint: preparePreview(target, previous) };
		}
		animation.paint(part);
		draw();
	}
	function enter(keepBase = false) {
		const paint = keepBase
			? (part: number) => {
					const shape = opening(part);
					positionReference(frame.reference, shape.plane);
					positionSurface(shape.reveal);
				}
			: preparePreview(null);
		const duration = layered() ? terrainIntroMs : 950;
		const start = performance.now();
		function tick(now: number) {
			const part = clamp((now - start) / duration, 0, 1);
			paint(part);
			draw();
			if (part < 1) transition = requestAnimationFrame(tick);
			else settle = undefined;
		}
		settle = () => {
			cancelAnimationFrame(transition);
			tick(start + duration);
		};
		tick(start);
	}
	function update(next: Frame) {
		const before = frame;
		const layout = !initialized || before.id !== next.id || !sameLayout(before.cells, next.cells);
		const mode =
			layout ||
			before.mode !== next.mode ||
			before.baseOnly !== next.baseOnly ||
			before.overhead !== next.overhead;
		const data =
			mode ||
			(!!animation && before.cells !== next.cells) ||
			before.playing !== next.playing ||
			before.smooth !== next.smooth ||
			next.strict !== before.strict ||
			next.delta !== before.delta ||
			before.cells.some(
				(c, i) => c.value !== next.cells[i]!.value || c.status !== next.cells[i]!.status,
			);
		const names =
			layout ||
			before.locale !== next.locale ||
			before.cells.some(
				(c, i) => c.name !== next.cells[i]!.name || c.group !== next.cells[i]!.group,
			);

		const animate =
			next.smooth !== false &&
			!before.playing &&
			!next.playing &&
			!mode &&
			!before.baseOnly &&
			before.basis === next.basis &&
			before.strict === next.strict &&
			before.delta === next.delta &&
			!reduceMotion.matches;
		frame = next;
		initialized = true;
		if (layout) mesh = undefined;
		if (names) areas = frame.cells.length >= 100 ? regions(frame.cells) : [];
		if (names || mode || (data && useContours())) drawBase(frame, board, areas);
		if (data && !blocksOnly()) drawCoverage(frame, coverage);
		uniforms.paired.value = frame.mode === "terrain" && frame.cells.some((c) => c.pair);
		uniforms.strict.value = frame.strict;
		uniforms.contours.value = useContours();
		// Reduce vertical exaggeration on dense maps without changing the values.
		reliefScale = useContours() ? 0.008 : clamp(4.15 / Math.pow(frame.cells.length, 0.3), 0.5, 1);
		// Moving either layer control must not restart an in-flight tween.
		if (data || before.plane !== next.plane || before.reference !== next.reference) {
			positionSurface(data ? 1 : reveal.value);
			positionReference(frame.reference);
		}
		cubeMaterial.uniforms.parity!.value =
			frame.plane && (frame.delta || frame.cells.some((c) => c.pair)) ? blockMidpoint : -1;
		let targets: Float32Array | null = null;
		if (data) {
			cancelAnimationFrame(transition);
			animation = undefined;
			batch = undefined;
			phase.value = 0;
			pendingBoard.value = board.texture;
			uniforms.coverage.value = coverage.texture;
			settle = undefined;
			columns.visible = false;
			surfaceMesh.visible = false;
			hover = -1;
			if (!useContours()) updateColumns();
			if (!blocksOnly() && frame.cells.some(active)) {
				if (!mesh) prepareMesh();
				targets = interpolate(mesh!, frame.cells, frame.strict);
				surfaceMesh.visible = !!targets;
				peaks = frame.cells
					.map((_, i) => i)
					.filter((i) => active(frame.cells[i]!))
					.sort((a, b) => {
						const c = frame.cells[a]!,
							d = frame.cells[b]!;
						const x = c.value!,
							y = d.value!;
						return (
							(frame.delta ? Math.abs(y) - Math.abs(x) : y - x) ||
							Number(d.status === "measured") - Number(c.status === "measured") ||
							d.w * d.h - c.w * c.h
						);
					});
			}
		}
		plane.visible = surfaceMesh.visible && uniforms.reference.value >= 0;
		guides.visible = plane.visible;
		const newView =
			layout || (before.mode === "contours") !== useContours() || before.overhead !== next.overhead;
		if (newView) resetView();

		const entering =
			(layout || before.mode !== next.mode) &&
			frame.smooth !== false &&
			!reduceMotion.matches &&
			!frame.playing;
		if (blocksOnly() && entering && newView) enter();
		else if (targets) moveSurface(targets, animate, entering && !useContours(), !newView);
		else draw();
	}
	function size(w: number, h: number, dpr: number) {
		width = w;
		height = h;
		if (!width || !height) return;
		cubeMaterial.uniforms.pixel!.value = dpr;
		renderer.setDrawingBufferSize(width, height, dpr);
		overlay.width = width * dpr;
		overlay.height = height * dpr;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		if (initialized) draw();
		else update(frame);
	}
	function resize() {
		size(canvas.clientWidth, canvas.clientHeight, Math.min(2, window.devicePixelRatio));
	}
	const observer = new ResizeObserver(resize);
	observer.observe(canvas);
	resize();
	function pick(e: PointerEvent) {
		const rect = canvas.getBoundingClientRect();
		ray.setFromCamera(
			new T.Vector2(
				(2 * (e.clientX - rect.left)) / width - 1,
				1 - (2 * (e.clientY - rect.top)) / height,
			),
			camera,
		);
		const objects: T.Object3D[] = [base];
		if (columns.visible) objects.push(columns);
		if (surfaceMesh.visible && reveal.value === 1) objects.push(surfaceMesh);
		for (const hit of ray.intersectObjects(objects, false)) {
			if (hit.instanceId != null) return indices[hit.instanceId] ?? -1;
			const local = hit.object.worldToLocal(hit.point);
			const i = containingCell(
				frame.cells,
				clamp(local.x / W + 0.5, 0, 1),
				clamp(local.z / D + 0.5, 0, 1),
			);
			if (i === -1) continue;
			if (hit.object === surfaceMesh && !active(frame.cells[i]!)) continue;
			return i;
		}
		return -1;
	}
	const pointers = new Map<number, T.Vector2>();
	let dragged = false;
	const events = new AbortController();
	const signal = events.signal;
	function pan(x: number, y: number) {
		const limit = Math.max(0.84, view.zoom * 0.58);
		view.panX = clamp(x, -width * limit, width * limit);
		view.panY = clamp(y, -height * limit, height * limit);
	}
	function zoom(factor: number, x = 0, y = 0) {
		const prev = view.zoom;
		view.zoom = clamp(prev * factor, 0.52, 16);
		pan(x + ((view.panX - x) * view.zoom) / prev, y + ((view.panY - y) * view.zoom) / prev);
		hover = -1;
		draw();
	}
	function pinch() {
		const [a, b] = [...pointers.values()];
		return a && b ? a.distanceTo(b) : 0;
	}
	canvas.addEventListener(
		"pointerdown",
		(e) => {
			if (e.button !== 0 && e.button !== 2) return;
			if (reveal.value < 1) settle?.();
			canvas.setPointerCapture(e.pointerId);
			pointers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
			dragged = pointers.size > 1 || e.button === 2;
		},
		{ signal },
	);
	canvas.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
	canvas.addEventListener(
		"pointermove",
		(e) => {
			const prev = pointers.get(e.pointerId);
			if (!prev) {
				if (e.pointerType !== "mouse") return;
				const target = pick(e);
				if (target !== hover) {
					hover = target;
					annotate();
					canvas.style.cursor = hover === -1 ? "grab" : "pointer";
				}
				return;
			}
			const dx = e.clientX - prev.x,
				dy = e.clientY - prev.y;
			if (!dragged && Math.hypot(dx, dy) < 4) return;
			dragged = true;
			hover = -1;
			const old = pinch();
			prev.set(e.clientX, e.clientY);
			canvas.style.cursor = "grabbing";
			if (pointers.size > 1 || e.shiftKey || e.buttons === 2 || useContours() || overhead()) {
				pan(view.panX + dx / pointers.size, view.panY + dy / pointers.size);
				if (old) {
					const rect = canvas.getBoundingClientRect();
					const [a, b] = [...pointers.values()];
					zoom(
						pinch() / old,
						(a!.x + b!.x - width) / 2 - rect.left,
						(a!.y + b!.y - height) / 2 - rect.top,
					);
				} else draw();
				return;
			}
			view.yaw -= dx * 0.0065;
			view.pitch = clamp(view.pitch + dy * 0.005, 0.055, 1.55);
			draw();
		},
		{ signal },
	);
	canvas.addEventListener(
		"pointerup",
		(e) => {
			if (!pointers.delete(e.pointerId)) return;
			if (!dragged) {
				const i = pick(e);
				if (i !== -1) onSelect(i);
			}
			hover = -1;
			canvas.style.cursor = "grab";
			annotate();
		},
		{ signal },
	);
	canvas.addEventListener("lostpointercapture", (e) => pointers.delete(e.pointerId), { signal });
	canvas.addEventListener(
		"pointerleave",
		() => {
			hover = -1;
			annotate();
		},
		{ signal },
	);
	canvas.addEventListener(
		"wheel",
		(e) => {
			e.preventDefault();
			zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX - width / 2, e.offsetY - height / 2);
		},
		{ passive: false, signal },
	);
	return {
		get introMs() {
			return layered() ? terrainIntroMs : 1280;
		},
		zoom,
		update,
		preview,
		focus(i) {
			const c = frame.cells[i];
			if (!c) return;
			settle?.();
			resetView();

			view.zoom = clamp(0.18 / Math.sqrt(c.w * c.h), 1.3, 10);
			draw();
			const [x, y] = anchor(i);
			pan(width * (width > 760 ? 0.43 : 0.5) - x, height * 0.48 - y);
			draw();
		},
		reset() {
			resetView();
			draw();
		},
		snapshot(w, h, dpr) {
			// Reproject into the card at print resolution. Restore the live
			// drawing buffers and camera synchronously, before the next paint.
			settle?.();
			const old = { ...view };
			const pointer = hover;
			try {
				capturing = true;
				hover = -1;
				view.panX *= w / width;
				view.panY *= h / height;
				size(w, h, dpr);
				const out = document.createElement("canvas");
				out.width = canvas.width;
				out.height = canvas.height;
				const target = out.getContext("2d")!;
				target.drawImage(canvas, 0, 0);
				target.drawImage(overlay, 0, 0);
				return out;
			} finally {
				capturing = false;
				hover = pointer;
				Object.assign(view, old);
				resize();
			}
		},
		dispose() {
			cancelAnimationFrame(transition);
			observer.disconnect();
			events.abort();
			scene.traverse((obj) => {
				if (obj instanceof T.Mesh || obj instanceof T.Line) {
					obj.geometry.dispose();
					obj.material.dispose();
				}
			});
			columns.dispose();
			board.texture.dispose();
			coverage.texture.dispose();
			followingBoard?.texture.dispose();
			priorMask?.texture.dispose();
			// A second viewer may reuse this canvas and its WebGL context.
			// Restore texture unpack flags before Three creates placeholder textures.
			renderer.resetState();
			renderer.dispose();
		},
	};
}
