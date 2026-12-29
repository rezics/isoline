import * as T from "three";
import { cellPaint, hatch, levels, levelFor, spectrum } from "./palette";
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
const home = { yaw: -0.2, pitch: 0.318, zoom: 1, panX: 0, panY: 0 };
const clamp = T.MathUtils.clamp;
const centerX = (c: Cell) => (c.x + c.w / 2 - 0.5) * W;
const centerZ = (c: Cell) => (c.y + c.h / 2 - 0.5) * D;
const fontFamily = '"Manrope Variable","Noto Sans CJK SC",sans-serif';

const vertexShader = `
varying vec3 world;
varying vec3 slope;
void main(){
  world=position;
  slope=normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader = `
varying vec3 world;
varying vec3 slope;
uniform bool contours;
uniform bool strict;
uniform float reference;
uniform sampler2D coverage;
uniform vec3 pigments[6];
float meshLine(vec2 uv){
  vec2 d=abs(fract(uv-.5)-.5)/max(fwidth(uv),vec2(.00001));
  return 1.-smoothstep(.0,.74,min(d.x,d.y));
}
void main(){
  vec2 uv=world.xz/vec2(${W.toFixed(2)},${D.toFixed(2)})+.5;
  vec2 mask=vec2(uv.x,1.-uv.y);
  float known=textureLod(coverage,mask,strict||contours?0.:4.4).r;
  float r=world.y/${H.toFixed(2)};
  vec3 ink=pigments[0];
  ${levels}
  vec3 n=normalize(slope);
  float light=dot(n,normalize(vec3(-.58,1.,.38)));
  ink*=contours?.95+.09*light:.825+.235*light;
  float grid=meshLine(uv*vec2(50.,32.));
  if(!contours) ink=mix(ink,vec3(.13,.21,.20),grid*.22);
  float d=max(fwidth(r),.00001);
  float bands=contours?15.:14.;
  float isoline=abs(fract(r*bands-.5)-.5)/(d*bands);
  if(d>.00002){
    float level=1.-smoothstep(.0,1.1,isoline);
    ink=mix(ink,contours?vec3(.22,.29,.27):vec3(1.,.98,.91),level*(contours?.55:.7));
    if(reference>=0.) ink=mix(ink,vec3(.16,.22,.2),.86*(1.-smoothstep(.0,1.35,abs(r-reference)/d)));
  }
  // A second, coarser footprint lets neighboring slopes join while fading
  // out over large holes. Discard invisible faces before they write depth.
  float support=textureLod(coverage,mask,5.85).r;
  float alpha=strict?step(.5,known):mix(.34*smoothstep(.02,.38,support),1.,known);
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

function drawBase(
	frame: Frame,
	board: SurfaceTexture,
	coverage: SurfaceTexture,
	areas: Region[],
	compact: boolean,
) {
	const { ctx } = board;
	const { width, height } = ctx.canvas;
	const mask = coverage.ctx;
	const scale = mask.canvas.width / width;
	mask.fillStyle = "black";
	mask.fillRect(0, 0, mask.canvas.width, mask.canvas.height);
	mask.fillStyle = "white";
	ctx.fillStyle = "#fcfbf6";
	ctx.fillRect(0, 0, width, height);
	const stroke = frame.cells.length < 70 ? 2 : 1;
	const showNames =
		!compact &&
		frame.mode === "terrain" &&
		!frame.baseOnly &&
		frame.cells.some((c) => c.value !== null && (!frame.strict || c.status === "measured"));
	ctx.lineWidth = 1.65;
	ctx.strokeStyle = hatch;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	// Keep small leaves uncluttered. The screen-space name layer takes over
	// when the map is magnified or the base is isolated.
	for (const c of frame.cells) {
		const x = c.x * width,
			y = c.y * height,
			w = c.w * width,
			h = c.h * height;
		const value =
			c.status === "unknown" || (frame.strict && c.status === "estimated") ? null : c.value;
		if (value !== null) {
			// Snap shared edges once. Extending every rectangle by half a pixel
			// leaks strict-mode fragments into adjacent missing cells.
			const l = Math.round(x * scale),
				t = Math.round(y * scale);
			mask.fillRect(l, t, Math.round((x + w) * scale) - l, Math.round((y + h) * scale) - t);
		}
		const { fill, ink } = cellPaint(value, c.status, frame.delta);
		const inset = Math.min(w / 8, h / 8, stroke * 0.5);
		ctx.fillStyle = fill;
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
		if (!showNames || areas.length || w < 85 || h < 30) continue;
		const size = Math.min(27, h / 2.3, w / 4.4);
		ctx.font = "580 " + size + "px " + fontFamily;
		if (size < 12 || ctx.measureText(c.name).width > w * 1.6) continue;
		ctx.save();
		ctx.fillStyle = ink;
		ctx.translate(x + w / 2, y + h / 2);
		ctx.scale(1, 1.8);
		ctx.fillText(c.name, 0, 0, w * 0.91);
		ctx.restore();
	}
	for (const region of areas) {
		const x = region.x * width,
			y = region.y * height,
			w = region.w * width,
			h = region.h * height;
		ctx.lineWidth = 2.8;
		ctx.strokeStyle = "#fffdf6";
		ctx.strokeRect(x, y, w, h);
		if (!showNames || w < 165 || h < 92) continue;
		ctx.save();
		ctx.translate(x + w / 2, y + h / 2);
		ctx.scale(1, 1.7);
		ctx.font = "690 28px " + fontFamily;
		const room = Math.min(w * 0.88, ctx.measureText(region.name).width);
		if (ctx.measureText(region.name).width <= room * 1.5) {
			ctx.fillStyle = "rgba(255,253,246,.88)";
			ctx.beginPath();
			ctx.roundRect(-room / 2 - 9, -20, room + 18, 40, 5);
			ctx.fill();
			ctx.fillStyle = "#243435";
			ctx.fillText(region.name, 0, 0, room);
		}
		ctx.restore();
	}
	board.texture.needsUpdate = true;
	coverage.texture.needsUpdate = true;
}

export type MapControls = {
	reset: () => void;
	zoom: (factor: number) => void;
	focus: (index: number) => void;
	update: (frame: Frame) => void;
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
	const camera = new T.PerspectiveCamera(20, 1, 0.1, 150);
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
	const base = new T.Mesh(
		new T.PlaneGeometry(W, D).rotateX(-Math.PI / 2),
		new T.MeshBasicMaterial({ map: board.texture }),
	);
	scene.add(base);
	const uniforms = {
		contours: { value: false },
		strict: { value: false },
		reference: { value: -1 },
		coverage: { value: coverage.texture },
		pigments: {
			value: spectrum.map((rgb) => new T.Vector3().fromArray(rgb).multiplyScalar(1 / 255)),
		},
	};
	const surfaceMesh = new T.Mesh(
		new T.BufferGeometry(),
		new T.ShaderMaterial({
			vertexShader,
			fragmentShader,
			uniforms,
			transparent: true,
			side: T.DoubleSide,
			forceSinglePass: true,
		}),
	);
	surfaceMesh.renderOrder = 1;
	scene.add(surfaceMesh);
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
        body=mix(body,vec3(.84,.87,.82),smoothstep(.133,.15,world.y));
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
	plane.add(lines(gridLines, 0x5d706f, 0.28), outline);
	plane.renderOrder = 2;
	const guides = lines(guideLines, 0x636f68, 0.29);
	scene.add(plane, guides);
	const cubeGeometry = new T.BoxGeometry(1, 1, 1);
	const cubeMaterial = new T.MeshStandardMaterial({ roughness: 0.78 });
	const cube = new T.Object3D();
	const color = new T.Color();
	let columns = new T.InstancedMesh(cubeGeometry, cubeMaterial, Math.max(1, initial.cells.length));
	const indices: number[] = [];
	scene.add(columns);
	const sun = new T.DirectionalLight(0xfffcf9, 2);
	sun.position.set(-4, 12, 6);
	scene.add(new T.AmbientLight(0xe2f5ff, 1.8), sun);
	const useColumns = () => frame.mode === "columns" && !frame.baseOnly;
	const useContours = () => frame.mode === "contours" && !frame.baseOnly;
	const topLevel = () => (frame.delta ? 0.5 : 0);
	const heightFor = (value: number) => levelFor(value, frame.delta) * (useColumns() ? 2.25 : H);
	const gap = () =>
		frame.baseOnly || useColumns() ? 0 : useContours() ? 0.02 : 3.75 * frame.separation;
	const active = (c: Cell) =>
		c.value !== null && c.status !== "unknown" && !(frame.strict && c.status === "estimated");
	const useBase = () => frame.baseOnly || (!columns.visible && !surfaceMesh.visible);
	function updateColumns() {
		if (columns.instanceMatrix.count < frame.cells.length) {
			scene.remove(columns);
			columns.dispose();
			columns = new T.InstancedMesh(cubeGeometry, cubeMaterial, frame.cells.length);
			scene.add(columns);
		}
		indices.length = 0;
		for (const [i, c] of frame.cells.entries()) {
			if (!active(c)) continue;
			const start = topLevel() * 2.25,
				end = heightFor(c.value!);
			const w = W * c.w,
				h = D * c.h;
			cube.scale.set(
				w - Math.min(w * 0.055, 0.075),
				Math.max(0.023, Math.abs(end - start)),
				h - Math.min(h * 0.055, 0.055),
			);
			cube.position.set(centerX(c), (end + start) / 2, centerZ(c));
			cube.updateMatrix();
			columns.setMatrixAt(indices.length, cube.matrix);
			columns.setColorAt(indices.length, color.set(cellPaint(c.value, c.status, frame.delta).fill));
			indices.push(i);
		}
		columns.count = indices.length;
		columns.instanceMatrix.needsUpdate = true;
		if (columns.instanceColor) columns.instanceColor.needsUpdate = true;
		columns.computeBoundingSphere();
		columns.visible = !!columns.count;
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
		surfaceMesh.geometry = geometry;
	}
	const ray = new T.Raycaster();
	const scratch = new T.Vector3();
	function project(x: number, y: number, z: number) {
		scratch.set(x, y, z).multiply(scene.scale).project(camera);
		return [((scratch.x + 1) * width) / 2, ((1 - scratch.y) * height) / 2] as const;
	}
	function anchor(i: number) {
		const c = frame.cells[i]!;
		const elevation =
			surfaceMesh.visible && mesh && active(c)
				? surfaceMesh.geometry.getAttribute("position").getY(mesh.first + i) * surfaceMesh.scale.y +
					gap()
				: columns.visible && active(c)
					? Math.max(topLevel() * 2.25, heightFor(c.value!))
					: 0;
		return project(centerX(c), elevation, centerZ(c));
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
		const margin = capturing ? 24 : 5;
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
		const [x, y] = project(centerX(c), 0, centerZ(c));
		const [u, v] = anchor(i);
		if (surfaceMesh.visible && !useContours() && active(c)) {
			ctx.setLineDash([3, 4]);
			line(u, v, x, y, "#34454c");
			ctx.setLineDash([]);
			pin(x, y, 3.5);
		}
		if (useBase() || useContours() || !active(c) || (!useColumns() && view.pitch < 0.66)) {
			ctx.beginPath();
			const left = (c.x - 0.5) * W,
				top = (c.y - 0.5) * D;
			for (const [a, b] of [
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1],
			] as const)
				ctx.lineTo(...project(left + a * c.w * W, 0, top + b * c.h * D));
			ctx.closePath();
			ctx.lineWidth = 3;
			ctx.strokeStyle = "#ffffffe0";
			ctx.stroke();
			ctx.lineWidth = 1.5;
			ctx.strokeStyle = "#263836";
			ctx.stroke();
			ctx.lineWidth = 1;
		}
		label(i, true);
	}
	// Screen-space labels stay sharp at high zoom. Very small rectangles simply
	// expose their names on hover, touch or keyboard-driven focus.
	function topLabels(selected: number) {
		if (view.pitch < 0.57) return;
		const contour = useContours();
		const pitch = Math.sin(view.pitch);
		const unit = (height * view.zoom) / span;
		const overview = areas.length > 0 && (W * unit) / Math.sqrt(frame.cells.length) < 91;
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
				const room = area.w * W * unit - 14;
				const roomY = area.h * D * unit * scene.scale.z * pitch;
				if (room < 46 || roomY < font * 2.1) continue;
				const [x, y] = project(
					(area.x + area.w / 2 - 0.5) * W,
					useColumns() ? 1.8 : 0,
					(area.y + area.h / 2 - 0.5) * D,
				);
				const msg = fit(area.name, room);
				const w = ctx.measureText(msg).width + 10,
					h = font + 8;
				const box = { x: x - w / 2, y: y - h / 2, w, h };
				if (!available(box)) continue;
				placed.push(box);
				stamp(msg, x, y, box);
			}
			return;
		}
		for (let i = 0; i < frame.cells.length; i++) {
			const c = frame.cells[i]!;
			if (i === selected || (!useBase() && !active(c))) continue;
			const [x, y] = anchor(i);
			if (x < 0 || x > width || y < 0 || y > height) continue;
			const spanX = c.w * W * unit;
			const spanY = c.h * D * scene.scale.z * unit * pitch;
			if (spanX < 44 || spanY < 14 || (contour && (spanX < 98 || spanY < 40))) continue;
			const room = Math.min(spanX * 0.84, 260);
			const value = readout(c);
			const scoreOnly = useColumns() && (spanX < 98 || spanY < font * 3.6);
			const showScore = !useBase() && (spanY > font * 3.35 || scoreOnly);
			const lines: string[] = [];
			const firstLine = fit(c.name, room);
			if (!scoreOnly) {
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
			if (columns.visible && indices.length < 100) {
				// Hide a label if a taller column would cover its text.
				const visible = (yy: number) => {
					ray.setFromCamera(new T.Vector2((2 * x) / width - 1, 1 - (2 * yy) / height), camera);
					const hit = ray.intersectObject(columns, false)[0];
					return hit?.instanceId !== undefined && indices[hit.instanceId] === i;
				};
				if (!visible(y - boxH * 0.37) || !visible(y + boxH * 0.37)) continue;
			}
			placed.push(box);
			if (contour) {
				ctx.fillStyle = "rgba(255,254,247,.84)";
				ctx.beginPath();
				ctx.roundRect(box.x, box.y, box.w, box.h, 2);
				ctx.fill();
				ctx.fillStyle = "#213436";
			} else ctx.fillStyle = cellPaint(active(c) ? c.value : null, c.status, frame.delta).ink;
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
		const [x, y] = project(right, plane.position.y, bottom);
		ctx.textAlign = "right";
		ctx.textBaseline = "middle";
		ctx.font = (capturing ? "670 14px " : width < 590 ? "650 11px " : "650 12px ") + fontFamily;
		const message = fit(frame.referenceLabel, Math.min(width * 0.5, 235));
		const w = ctx.measureText(message).width + 13;
		const inset = width < 590 ? 12 : 70;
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
	let peaks: number[] = [];
	function annotate() {
		ctx.clearRect(0, 0, width, height);
		placed.length = 0;
		const selected = hover !== -1 ? hover : (frame.selected ?? -1);
		if (frame.cells[selected]) marker(selected);
		if (useColumns() || useContours() || useBase()) {
			topLabels(selected);
			return;
		}
		referenceLabel();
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
				if ((pass === 0 && c.status !== "measured") || (pass < 2 && shown.has(c.display))) continue;
				const [x] = anchor(i);
				if (anchors.some((p) => Math.abs(p - x) < Math.min(width / 7, 123))) continue;
				if (label(i, false)) {
					anchors.push(x);
					shown.add(c.display);
					if (
						anchors.length === 1 &&
						(max > 1 || height > 350) &&
						showLow &&
						low !== i &&
						label(low, false, true)
					) {
						anchors.push(anchor(low)[0]);
						shown.add(frame.cells[low]!.display);
					}
				}
				if (anchors.length >= max) break highlights;
			}
	}
	let span = 1;
	function resetView() {
		Object.assign(view, home);
		if (useContours()) {
			view.yaw = 0;
			view.pitch = Math.PI / 2 - 0.00001;
		} else if (useBase() || useColumns()) view.pitch = useColumns() ? 1.04 : 1.09;
		hover = -1;
	}
	function draw() {
		if (!width || !height) return;
		const { pitch, yaw } = view;
		const tall = clamp(height / width, 0.5, 1.35);
		const single = useBase() || useContours();
		scene.scale.set(
			1,
			1 + (tall - 0.5) * 0.94,
			(useColumns() ? 1.28 : single ? 1.36 : 1) + (tall - 0.5) * 0.57,
		);
		const reliefHeight = H * surfaceMesh.scale.y;
		const focus =
			(single ? -0.17 : useColumns() ? 0.94 : (gap() + reliefHeight) / 2 - 0.28) * scene.scale.y;
		const distance = 52;
		const depth = W * Math.abs(Math.sin(yaw)) + D * scene.scale.z * Math.abs(Math.cos(yaw));
		const vertical =
			(single ? 0.41 : useColumns() ? 2.56 : reliefHeight + 0.65 + gap()) * scene.scale.y;
		const bounds = (depth * Math.sin(pitch) + vertical * Math.cos(pitch)) * 1.095;
		const minSpan = single
			? useContours()
				? 11.2
				: 13
			: useColumns()
				? 12.65
				: 5.3 + reliefHeight + gap();
		span = Math.max(bounds, minSpan, ((width < 760 ? 22.7 : 24) * height) / width);
		camera.aspect = width / height;
		camera.fov = (2 * Math.atan(span / (2 * distance * view.zoom)) * 180) / Math.PI;
		camera.position.set(
			distance * Math.cos(pitch) * Math.sin(yaw),
			focus + distance * Math.sin(pitch),
			distance * Math.cos(pitch) * Math.cos(yaw),
		);
		camera.lookAt(0, focus, 0);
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
	function moveSurface(values: Float32Array, animate: boolean) {
		const pos = surfaceMesh.geometry.getAttribute("position");
		const previous = animate ? Float32Array.from(values, (_, i) => pos.getY(i)) : null;
		const start = performance.now();
		function tick(now = performance.now()) {
			const f = previous ? clamp((now - start) / 250, 0, 1) : 1;
			const eased = f * f * (3 - 2 * f);
			for (let i = 0; i < pos.count; i++) {
				const target = heightFor(values[i]!);
				pos.setY(i, previous ? T.MathUtils.lerp(previous[i]!, target, eased) : target);
			}
			pos.needsUpdate = true;
			surfaceMesh.geometry.computeVertexNormals();
			surfaceMesh.geometry.computeBoundingSphere();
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
	function update(next: Frame) {
		const before = frame;
		const layout = !initialized || before.id !== next.id || !sameLayout(before.cells, next.cells);
		const mode = layout || before.mode !== next.mode || before.baseOnly !== next.baseOnly;
		const data =
			mode ||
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
		const prevBase = useBase();
		const animate =
			!mode &&
			!before.baseOnly &&
			!prevBase &&
			before.basis === next.basis &&
			before.strict === next.strict &&
			before.delta === next.delta &&
			!reduceMotion.matches;
		frame = next;
		initialized = true;
		if (layout) mesh = undefined;
		if (names) areas = frame.cells.length >= 100 ? regions(frame.cells) : [];
		if (data || names) drawBase(frame, board, coverage, areas, width < 610);
		uniforms.strict.value = frame.strict;
		uniforms.contours.value = useContours();
		uniforms.reference.value =
			frame.reference !== null && frame.plane && !frame.baseOnly
				? levelFor(frame.reference, frame.delta)
				: -1;
		surfaceMesh.position.y = gap();
		// Reduce vertical exaggeration on dense maps without changing the values.
		surfaceMesh.scale.y = useContours()
			? 0.008
			: clamp(4.15 / Math.pow(frame.cells.length, 0.3), 0.5, 1);
		plane.position.y =
			gap() + heightFor(frame.reference ?? 0) * (useColumns() ? 1 : surfaceMesh.scale.y);
		guides.scale.y = plane.position.y;
		let targets: Float32Array | null = null;
		if (data) {
			cancelAnimationFrame(transition);
			settle = undefined;
			columns.visible = false;
			surfaceMesh.visible = false;
			hover = -1;
			if (useColumns()) updateColumns();
			else if (!frame.baseOnly && frame.cells.some(active)) {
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
		plane.visible = !useBase() && !useContours() && uniforms.reference.value >= 0;
		guides.visible = plane.visible && !useColumns();
		if (mode || prevBase !== useBase()) resetView();
		if (before.separation !== frame.separation) {
			view.zoom = 1;
			view.panX = 0;
			view.panY = 0;
		}
		if (targets) moveSurface(targets, animate);
		else draw();
	}
	function size(w: number, h: number, dpr: number) {
		const wasCompact = width < 610;
		width = w;
		height = h;
		if (!width || !height) return;
		renderer.setDrawingBufferSize(width, height, dpr);
		overlay.width = width * dpr;
		overlay.height = height * dpr;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		if (initialized) {
			if (wasCompact !== width < 610) drawBase(frame, board, coverage, areas, width < 610);
			draw();
		} else update(frame);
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
		if (surfaceMesh.visible) objects.push(surfaceMesh);
		for (const hit of ray.intersectObjects(objects, false)) {
			if (hit.instanceId != null) return indices[hit.instanceId] ?? -1;
			const i = containingCell(
				frame.cells,
				clamp(hit.point.x / W + 0.5, 0, 1),
				clamp(hit.point.z / scene.scale.z / D + 0.5, 0, 1),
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
			if (pointers.size > 1 || e.shiftKey || e.buttons === 2 || useContours()) {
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
		zoom,
		update,
		focus(i) {
			const c = frame.cells[i];
			if (!c) return;
			settle?.();
			resetView();
			if (!useBase() && !useColumns() && !useContours()) view.pitch = active(c) ? 0.87 : 0.25;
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
			// A second viewer may reuse this canvas and its WebGL context.
			// Restore texture unpack flags before Three creates placeholder textures.
			renderer.resetState();
			renderer.dispose();
		},
	};
}
