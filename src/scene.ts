import * as T from "three";
import { paint, levels, spectrum } from "./palette";
import { type Frame, surface, formatValue } from "./terrain";

const W = 18,
	D = 7.6;
const home = { yaw: -0.2, pitch: 0.318, zoom: 1, panX: 0, panY: 0 };
const heightFor = (value: number) => 2.42 + 1.96 * value;
const floorOfPeak = heightFor(1);
const clamp = T.MathUtils.clamp;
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
uniform bool showPlane;
uniform vec3 pigments[6];
float meshLine(vec2 uv){
  vec2 d=abs(fract(uv-.5)-.5)/fwidth(uv);
  return 1.-smoothstep(.0,.76,min(d.x,d.y));
}
void main(){
  float r=(world.y-2.42)/1.96;
  vec3 ink=pigments[0];
  ${levels}
  vec3 n=normalize(slope);
  float light=dot(n,normalize(vec3(-.6,1.,.34)));
  ink*=.795+.255*light;
  float grid=meshLine((world.xz+vec2(9.,3.8))*vec2(2.78,4.21));
  ink=mix(ink, vec3(.13,.21,.20),grid*.26);
  float isoline=abs(fract(r*6.-.5)-.5)/max(fwidth(r*6.),.001);
  ink=mix(ink,vec3(1.,.98,.91),.66*(1.-smoothstep(0.,1.,isoline)));
  if(showPlane) ink=mix(ink,vec3(.16,.22,.2),.83*(1.-smoothstep(.0,1.12,abs(r-1.)/max(fwidth(r),.001))));
  gl_FragColor=vec4(ink,1.);
}`;

function gridTexture(frame: Frame, ctx: CanvasRenderingContext2D, narrow: boolean) {
	const { size, cells, measured } = frame;
	const width = ctx.canvas.width,
		height = ctx.canvas.height;
	const w = width / size,
		h = height / size;
	ctx.fillStyle = "#faf9f3";
	ctx.fillRect(0, 0, width, height);
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";

	for (const [i, cell] of cells.entries()) {
		const x = (i % size) * w,
			z = Math.floor(i / size) * h;
		const { fill, ink } = paint(cell.value, measured);
		ctx.fillStyle = fill;
		ctx.fillRect(x + 1, z + 1, w - 2, h - 2);
		if (narrow && !measured && !frame.baseOnly) continue;
		ctx.save();
		ctx.translate(x + w / 2, z + h * 0.49);
		ctx.scale(1, frame.baseOnly ? 1.21 : measured ? 1 : 2.15);
		ctx.font = measured
			? "600 25px Manrope Variable, sans-serif"
			: frame.baseOnly
				? '550 29px "Noto Sans CJK SC",sans-serif'
				: '500 26px "Noto Sans CJK SC",sans-serif';
		ctx.fillStyle = ink;
		ctx.fillText(cell.name, 0, 0, w * 0.92);
		ctx.restore();
	}
}

export type MapControls = {
	reset: () => void;
	zoom: (factor: number) => void;
	update: (frame: Frame) => void;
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
	const pitchDefault = () => (frame.measured ? 1.03 : frame.baseOnly ? 1.065 : home.pitch);
	const gap = () => (frame.measured || frame.baseOnly ? 0 : 3.75 * frame.separation - 2.42);
	view.pitch = pitchDefault();
	let hover = -1;
	const surfaceMesh = new T.Mesh(
		new T.PlaneGeometry(W, D, 180, 110).rotateX(-Math.PI / 2),
		new T.ShaderMaterial({
			vertexShader,
			fragmentShader,
			uniforms: {
				showPlane: { value: true },
				pigments: {
					value: spectrum.map((rgb) => new T.Vector3().fromArray(rgb).multiplyScalar(1 / 255)),
				},
			},
			side: T.DoubleSide,
		}),
	);
	scene.add(surfaceMesh);
	const gridCanvas = document.createElement("canvas");
	gridCanvas.width = 2048;
	gridCanvas.height = 1024;
	const grid = gridCanvas.getContext("2d")!;
	const texture = new T.CanvasTexture(gridCanvas);
	texture.colorSpace = T.SRGBColorSpace;
	texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
	const base = new T.Mesh(
		new T.PlaneGeometry(W, D).rotateX(-Math.PI / 2),
		new T.MeshBasicMaterial({ map: texture }),
	);
	scene.add(base);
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
	plane.position.y = floorOfPeak;
	const gridLines: number[] = [];
	const [left, right, top, bottom] = [-W / 2 - 0.36, W / 2 + 0.36, -D / 2 - 0.35, D / 2 + 0.35];
	for (let i = 0; i <= 20; i++) {
		const x = left + ((right - left) * i) / 20,
			z = top + ((bottom - top) * i) / 20;
		gridLines.push(x, 0, top, x, 0, bottom, left, 0, z, right, 0, z);
	}
	function lines(coords: number[], color: number, opacity: number) {
		const geometry = new T.BufferGeometry();
		geometry.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
		return new T.LineSegments(
			geometry,
			new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
		);
	}
	plane.add(
		lines(gridLines, 0x5d706f, 0.28),
		lines(
			[
				left,
				0,
				top,
				right,
				0,
				top,
				right,
				0,
				top,
				right,
				0,
				bottom,
				right,
				0,
				bottom,
				left,
				0,
				bottom,
				left,
				0,
				bottom,
				left,
				0,
				top,
			],
			0x445c5e,
			0.82,
		),
	);
	scene.add(plane);
	const guides = lines(
		[
			left + 0.36,
			0,
			top + 0.35,
			left + 0.36,
			floorOfPeak,
			top + 0.35,
			right - 0.36,
			0,
			top + 0.35,
			right - 0.36,
			floorOfPeak,
			top + 0.35,
			left + 0.36,
			0,
			bottom - 0.35,
			left + 0.36,
			floorOfPeak,
			bottom - 0.35,
			right - 0.36,
			0,
			bottom - 0.35,
			right - 0.36,
			floorOfPeak,
			bottom - 0.35,
		],
		0x636f68,
		0.29,
	);
	scene.add(guides);
	const columns = Array.from({ length: 16 }, (_, i) => {
		const cube = new T.Mesh(
			new T.BoxGeometry(W / 4 - 0.17, 1, D / 4 - 0.1),
			new T.MeshStandardMaterial({ roughness: 0.78 }),
		);
		cube.position.set(
			(((i % 4) + 0.5) / 4 - 0.5) * W,
			0,
			((Math.floor(i / 4) + 0.5) / 4 - 0.5) * D,
		);
		cube.userData.index = i;
		scene.add(cube);
		return cube;
	});
	const sun = new T.DirectionalLight(0xffffff, 2.15);
	sun.position.set(-4, 12, 6);
	scene.add(new T.AmbientLight(0xe2f5ff, 1.79), sun);

	const ray = new T.Raycaster();
	const scratch = new T.Vector3();
	function project(x: number, y: number, z: number) {
		scratch.set(x, y, z).multiply(scene.scale).project(camera);
		return [((scratch.x + 1) * width) / 2, ((1 - scratch.y) * height) / 2] as const;
	}
	function anchor(i: number) {
		const s = frame.size;
		return project(
			(((i % s) + 0.5) / s - 0.5) * W,
			frame.measured
				? frame.cells[i]?.run
					? columns[i]!.scale.y
					: 0
				: frame.baseOnly
					? 0
					: heightFor(frame.cells[i]!.value!) + gap(),
			((Math.floor(i / s) + 0.5) / s - 0.5) * D,
		);
	}
	function line(x: number, y: number, dx: number, dy: number, color: string) {
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(dx, dy);
		ctx.strokeStyle = color;
		ctx.stroke();
	}
	function label(i: number, dx: number, dy: number, active = false) {
		const cell = frame.cells[i];
		if (!cell) return;
		const [x, y] = anchor(i);
		const font = width < 650 ? 11 : 13;
		const name = cell.name,
			value = formatValue(cell.value, frame.measured);
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		ctx.font = "600 " + font + 'px "Manrope Variable","Noto Sans CJK SC",sans-serif';
		const nw = ctx.measureText(name).width;
		const w = nw + ctx.measureText(value).width + 30;
		const lx = clamp(x + dx - (dx > 0 ? 0 : dx === 0 ? w / 2 : w), 5, width - w - 5);
		const ly = clamp(y + dy, !active && width > 760 ? 49 : 18, height - 18);
		line(x, y, clamp(x, lx + 12, lx + w - 12), ly, "#435250");
		ctx.beginPath();
		ctx.arc(x, y, 4, 0, Math.PI * 2);
		ctx.fillStyle = "#2f3e41";
		ctx.fill();
		ctx.strokeStyle = "white";
		ctx.lineWidth = 1.8;
		ctx.stroke();
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.roundRect(lx, ly - 15, w, 30, 3);
		ctx.shadowColor = "rgba(13,61,79,.18)";
		ctx.shadowBlur = 10;
		ctx.shadowOffsetY = 2;
		ctx.fillStyle = active ? "#263836" : "rgba(255,255,255,.97)";
		ctx.fill();
		ctx.shadowBlur = 0;
		ctx.shadowOffsetY = 0;
		ctx.fillStyle = active ? "#fff" : "#263836";
		ctx.fillText(name, lx + 10, ly);
		ctx.fillStyle = active ? "#f5bf91" : "#9b421d";
		ctx.fillText(value, lx + 19 + nw, ly);
	}
	function annotate() {
		ctx.clearRect(0, 0, width, height);
		if (hover >= 0 && !frame.measured) {
			if (!frame.baseOnly) {
				const [u, v] = anchor(hover);
				const [x, y] = project(
					(((hover % 10) + 0.5) / 10 - 0.5) * W,
					0,
					((Math.floor(hover / 10) + 0.5) / 10 - 0.5) * D,
				);
				ctx.setLineDash([3, 4]);
				line(u, v, x, y, "#34454c");
				ctx.setLineDash([]);
				ctx.beginPath();
				ctx.arc(x, y, 4.2, 0, Math.PI * 2);
				ctx.fillStyle = "#34454c";
				ctx.fill();
				ctx.lineWidth = 1.5;
				ctx.strokeStyle = "white";
				ctx.stroke();
				ctx.lineWidth = 1;
			}
			label(hover, 0, -47, true);
			return;
		}
		if (frame.baseOnly) return;
		if (
			view.zoom > 1.3 ||
			Math.abs(view.yaw - home.yaw) > 0.45 ||
			Math.abs(view.pitch - pitchDefault()) > 0.25
		) {
			if (hover >= 0) label(hover, 0, -47, true);
			return;
		}
		const small = width < 760;
		if (!frame.measured) {
			label(11, small ? 0 : 36, small ? -34 : -45);
			if (width > 560) label(25, 25, -49);
			if (width > 940 && height > 420 && anchor(17)[0] - anchor(25)[0] > 105) label(17, 46, -45);
			if (frame.plane && !small) {
				const [x, y] = project(right, floorOfPeak + gap(), bottom);
				const tx = clamp(x + 4, 130, width - 73);
				line(x, y, tx - 4, y + 32, "#536561");
				ctx.textAlign = "right";
				ctx.textBaseline = "middle";
				ctx.font = '600 12px "Manrope Variable",sans-serif';
				ctx.fillStyle = "#fafaf6";
				ctx.beginPath();
				ctx.roundRect(tx - 115, y + 32, 120, 24, 5);
				ctx.fill();
				ctx.fillStyle = "#3b5350";
				ctx.fillText("人类基准  1.00×", tx - 4, y + 44);
			}
		} else {
			const compact = width < 700;
			const size = compact ? 10 : Math.min(14, Math.max(10, height / 47));
			ctx.textAlign = "center";
			ctx.textBaseline = "middle";
			frame.cells.forEach((cell, i) => {
				if (!cell.run) return;
				const [x, y] = anchor(i);
				if (hover === i) {
					ctx.strokeStyle = cell.value! > 0.78 ? "#fff" : "#34377d";
					line(x - size * 2, y + size * 1.6, x + size * 2, y + size * 1.6, ctx.strokeStyle);
				}
				ctx.fillStyle = cell.value! > 0.78 ? "#ffffff" : "#182923";
				ctx.font = "650 " + size + 'px "Manrope Variable",sans-serif';
				const maxWidth = Math.min(width * 0.18, height * 0.315) * view.zoom;
				ctx.fillText(cell.name, x, y - size * 0.68, maxWidth);
				ctx.font = "800 " + (size + 1) + 'px "Manrope Variable",sans-serif';
				ctx.fillText(formatValue(cell.value, true), x, y + size * 0.68, maxWidth);
			});
		}
	}
	function draw() {
		const { pitch, yaw } = view;
		const tall = clamp(height / width, 0.5, 1.35);
		scene.scale.set(
			1,
			1 + (tall - 0.5) * 0.94,
			(frame.measured ? 1.28 : frame.baseOnly ? 1.36 : 1) + (tall - 0.5) * 0.57,
		);
		const focus =
			(frame.measured ? 0.92 : frame.baseOnly ? -0.34 : 3.57 + gap() / 2) * scene.scale.y;
		const distance = 52;
		// Reserve room for the entire projected cuboid as the camera orbits.
		const depth = W * Math.abs(Math.sin(yaw)) + D * scene.scale.z * Math.abs(Math.cos(yaw));
		const vertical = (frame.measured ? 2.56 : frame.baseOnly ? 0.35 : 7.91 + gap()) * scene.scale.y;
		const bounds = (depth * Math.sin(pitch) + vertical * Math.cos(pitch)) * 1.095;
		const minSpan = frame.measured ? 12.6 : frame.baseOnly ? 13 : 12.17 + gap();
		const span = Math.max(bounds, minSpan, ((width < 760 ? 22.7 : 24) * height) / width);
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
	const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
	const pos = surfaceMesh.geometry.getAttribute("position");
	const previous = new Float32Array(pos.count),
		target = new Float32Array(pos.count);
	function morph(start: number, duration: number) {
		const fraction = Math.min(1, (performance.now() - start) / duration);
		const eased = fraction * fraction * (3 - 2 * fraction);
		for (let i = 0; i < pos.count; i++)
			pos.setY(i, T.MathUtils.lerp(previous[i]!, target[i]!, eased));
		pos.needsUpdate = true;
		surfaceMesh.geometry.computeVertexNormals();
		surfaceMesh.geometry.computeBoundingSphere();
		draw();
		if (fraction < 1) transition = requestAnimationFrame(() => morph(start, duration));
	}
	function update(next: Frame, resized = false) {
		const delta = Math.abs(next.progress - frame.progress);
		const animate =
			!frame.measured && !next.measured && !reduceMotion.matches && delta > 0.01 && delta < 0.07;
		const modeChanged = frame.measured !== next.measured || frame.baseOnly !== next.baseOnly;
		if (frame.separation !== next.separation) {
			view.zoom = 1;
			view.panX = 0;
			view.panY = 0;
		}
		frame = next;
		if (modeChanged) {
			hover = -1;
			Object.assign(view, home);
			view.pitch = pitchDefault();
		}
		surfaceMesh.visible = !frame.measured && !frame.baseOnly;
		surfaceMesh.position.y = gap();
		plane.position.y = floorOfPeak + gap();
		guides.scale.y = plane.position.y / floorOfPeak;
		plane.visible = frame.plane;
		guides.visible = frame.plane;
		surfaceMesh.material.uniforms.showPlane!.value = frame.plane;
		// Spacing and reference-plane toggles only affect transforms and uniforms.
		// Keep the geometry, label texture and any ongoing time transition intact.
		if (!resized && !modeChanged && delta === 0) {
			draw();
			return;
		}
		cancelAnimationFrame(transition);
		for (const [i, cube] of columns.entries()) {
			const score = frame.cells[i]?.value;
			cube.visible = frame.measured && score != null;
			if (cube.visible && score != null) {
				cube.scale.y = 0.075 + 2.1 * score;
				cube.position.y = cube.scale.y / 2;
				cube.material.color.set("#dbece2").lerp(new T.Color("#77a59b"), Math.min(score * 1.6, 1));
				if (score > 0.55) cube.material.color.lerp(new T.Color("#254848"), (score - 0.55) / 0.45);
			}
		}
		if (surfaceMesh.visible) {
			for (let i = 0; i < pos.count; i++) {
				previous[i] = pos.getY(i);
				target[i] = heightFor(
					surface(pos.getX(i) / W + 0.5, pos.getZ(i) / D + 0.5, frame.progress),
				);
			}
		}
		gridTexture(frame, grid, width < 665);
		texture.needsUpdate = true;
		if (!surfaceMesh.visible) draw();
		else morph(animate ? performance.now() : -1000, 310);
	}
	function resize() {
		width = canvas.clientWidth;
		height = canvas.clientHeight;
		if (!width || !height) return;
		const dpr = Math.min(2, window.devicePixelRatio);
		renderer.setPixelRatio(dpr);
		renderer.setSize(width, height, false);
		overlay.width = width * dpr;
		overlay.height = height * dpr;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		update(frame, true);
	}
	const observer = new ResizeObserver(resize);
	observer.observe(canvas);
	resize();
	function pick(e: PointerEvent) {
		const rect = canvas.getBoundingClientRect();
		ray.setFromCamera(
			new T.Vector2(
				((e.clientX - rect.left) / width) * 2 - 1,
				1 - ((e.clientY - rect.top) / height) * 2,
			),
			camera,
		);
		const hit = ray.intersectObjects(
			frame.measured
				? [base, ...columns.filter((c) => c.visible)]
				: frame.baseOnly
					? [base]
					: [base, surfaceMesh],
			false,
		)[0];
		if (!hit) return -1;
		if (hit.object.userData.index != null) return hit.object.userData.index;
		const cell = (v: number) => clamp(Math.floor((v + 0.5) * frame.size), 0, frame.size - 1);
		return cell(hit.point.x / W) + cell(hit.point.z / scene.scale.z / D) * frame.size;
	}
	const pointers = new Map<number, T.Vector2>();
	let dragged = false;
	const events = new AbortController();
	const signal = events.signal;
	function zoom(factor: number, x = 0, y = 0) {
		const prev = view.zoom;
		view.zoom = clamp(prev * factor, 0.52, 3.6);
		view.panX = clamp(x + ((view.panX - x) * view.zoom) / prev, -width * 0.84, width * 0.84);
		view.panY = clamp(y + ((view.panY - y) * view.zoom) / prev, -height * 0.84, height * 0.84);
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
			if (pointers.size > 1 || e.shiftKey || e.buttons === 2) {
				view.panX = clamp(view.panX + dx / pointers.size, -width * 0.84, width * 0.84);
				view.panY = clamp(view.panY + dy / pointers.size, -height * 0.84, height * 0.84);
				if (old) zoom(pinch() / old);
				else draw();
				return;
			}
			view.yaw -= dx * 0.0065;
			view.pitch = clamp(view.pitch + dy * 0.005, 0.055, 1.55);
			canvas.style.cursor = "grabbing";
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
		reset() {
			Object.assign(view, home);
			view.pitch = pitchDefault();
			hover = -1;
			draw();
		},
		dispose() {
			cancelAnimationFrame(transition);
			observer.disconnect();
			events.abort();
			scene.traverse((obj) => {
				if (obj instanceof T.Mesh || obj instanceof T.LineSegments) {
					obj.geometry.dispose();
					obj.material.dispose();
				}
			});
			texture.dispose();
			renderer.dispose();
		},
	};
}
