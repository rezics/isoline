import * as T from "three";
import { arrival, ease } from "./replay";
import { levelFor, blockColor } from "./palette";
import type { Cell, Frame } from "./terrain";

const blockDepth = 2.65;
const foot = 0.16;
export const blockHeight = foot + blockDepth;
export const blockMidpoint = foot + blockDepth * 0.5;

// One draw call for the whole treemap. Edge widths are in screen pixels.
// Faces share the same material so that seams stay crisp during an orbit.
export function blockMaterial() {
	return new T.ShaderMaterial({
		transparent: true,
		uniforms: { pixel: { value: 1 }, parity: { value: -1 } },
		vertexShader: `
			attribute float estimated;
			attribute float fill;
			varying float hatch;
			varying float progress;
			varying vec3 ink;
			varying vec3 face;
			varying vec3 local;
			varying float elevation;
			void main(){
				local = position;
				face = normal;
				ink = instanceColor;
				hatch = estimated;
				progress = fill;
				vec4 point = instanceMatrix * vec4(position,1.);
				elevation = point.y;
				gl_Position = projectionMatrix * modelViewMatrix * point;
			}
		`,
		fragmentShader: `
			uniform float pixel;
			uniform float parity;
			varying float hatch;
			varying float progress;
			varying vec3 ink;
			varying vec3 face;
			varying vec3 local;
			varying float elevation;
			void main(){
				vec3 edge = (.5-abs(local))/max(fwidth(local)*pixel,vec3(.00001));
				vec3 color = ink;
				// A new observation spreads across the top of its own tile.
				// Keep its full height from the start, including a true zero.
				float alpha=1.;
				float glow=0.;
				if(progress<1.){
					vec2 rel=abs(local.xz)*2.;
					float radius=mix(length(rel)*.7071,max(rel.x,rel.y),.68);
					float front=face.y>.5?radius:.6+.38*(.5-local.y);
					float wave=1.55*progress-front;
					alpha=smoothstep(0.,.36,wave);
					if(alpha<.01) discard;
					glow=smoothstep(.01,.24,wave)*(1.-smoothstep(.24,.54,wave));
					color=mix(color,vec3(1.,.97,.82),.52*glow);
				}
				if (face.y > .5) {
					float rim = min(edge.x,edge.z);
					color *= 1.0 - .033*local.z - .021*local.x;
					float pattern = abs(fract((gl_FragCoord.x+gl_FragCoord.y)/(pixel*8.))-.5);
					color=mix(color,vec3(.39,.29,.52),.21*hatch*(1.-smoothstep(.03,.15,pattern)));
					color=mix(color,vec3(1.,.975,.81),glow*(.12+.72*(1.-smoothstep(0.,5.,rim))));
					color=mix(vec3(1.,.993,.96),color,smoothstep(.18,1.+glow,rim));
				} else {
					float top = local.y+.5;
					color *= (.48+.24*top+.07*face.z-.08*face.x);
					color *= .85+.15*smoothstep(0.,.4,elevation);
					float corner = abs(face.x)>.5 ? edge.z : edge.x;
					color *= .84+.16*smoothstep(0.,1.,corner);
					color=mix(color,vec3(1.,.91,.67),glow*.66*smoothstep(.48,1.,top));
					if(parity>=0.) {
						float line=abs(elevation-parity)/max(.00001,fwidth(elevation)*pixel);
						color=mix(color,vec3(.99,.98,.89),.80*(1.-smoothstep(.05,.9,line)));
					}
				}
				gl_FragColor=vec4(color,alpha);
			}
		`,
	});
}

export function blockGeometry(n: number) {
	const geometry = new T.BoxGeometry();
	geometry.setAttribute("estimated", new T.InstancedBufferAttribute(new Float32Array(n), 1));
	geometry.setAttribute("fill", new T.InstancedBufferAttribute(new Float32Array(n), 1));
	return geometry;
}

export function blockState(frame: Pick<Frame, "strict" | "delta">, cells: Cell[]) {
	return cells.map((c) => {
		if (c.value === null || c.status === "unknown" || (frame.strict && c.status === "estimated"))
			return null;
		const level = levelFor(c.value, frame.delta);
		return {
			height: foot + level * blockDepth,
			color: blockColor(level, c.status === "estimated" && !c.pair),
			estimated: c.status === "estimated",
		};
	});
}
type Blocks = ReturnType<typeof blockState>;

// Interpolate scores only between known endpoints. The appearance of a
// newly observed tile is a separate material effect, never a score ramp.
export function placeBlocks(
	mesh: T.InstancedMesh,
	cells: Cell[],
	width: number,
	depth: number,
	indices: number[],
	heights: number[],
	before: Blocks | null,
	after: Blocks,
	part: number,
	added?: readonly boolean[],
	fills?: number[],
) {
	const matrix = new T.Matrix4();
	const tint = new T.Color();
	const hatch = mesh.geometry.getAttribute("estimated");
	const fill = mesh.geometry.getAttribute("fill");
	// Stagger only the batch that just arrived, leaving old cells untouched.
	const arrivals = before
		? after.reduce((n, b, i) => n + Number(!!b && (!before[i] || !!added?.[i])), 0)
		: 0;
	const spread = before ? Math.min(0.46, 0.045 * Math.max(0, arrivals - 1)) : 0.52;
	const t = ease(part);
	indices.length = 0;
	for (let i = 0; i < cells.length; i++) {
		const c = cells[i]!,
			start = before?.[i],
			end = after[i];
		heights[i] = 0;
		if (fills) fills[i] = 0;
		if (!end && !start) continue;
		const source = start ?? end!,
			target = end ?? start!;
		const fraction = !start || added?.[i] ? arrival(c, part, spread) : end ? 1 : 1 - t;
		if (fraction <= 0) continue;
		const h = source.height + (target.height - source.height) * t;
		heights[i] = h;
		if (fills) fills[i] = fraction;
		const w = width * c.w,
			d = depth * c.h;
		matrix.makeScale(w - Math.min(w * 0.028, 0.016), h, d - Math.min(d * 0.028, 0.016));
		matrix.setPosition((c.x + c.w / 2 - 0.5) * width, h / 2, (c.y + c.h / 2 - 0.5) * depth);
		const channel = (k: number) => {
			const color = source.color[k]! * (1 - t) + target.color[k]! * t;
			return color / 255;
		};
		const slot = indices.length;
		mesh.setMatrixAt(slot, matrix);
		mesh.setColorAt(slot, tint.setRGB(channel(0), channel(1), channel(2)));
		fill.setX(slot, fraction);
		hatch.setX(slot, Number(source.estimated) * (1 - t) + Number(target.estimated) * t);
		indices.push(i);
	}
	mesh.count = indices.length;
	mesh.instanceMatrix.needsUpdate = true;
	if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
	hatch.needsUpdate = true;
	fill.needsUpdate = true;
	// Raycasting needs a stable bound even during a staggered entrance.
	if (!mesh.boundingSphere)
		mesh.boundingSphere = new T.Sphere(
			new T.Vector3(),
			Math.hypot(width / 2, depth / 2, blockHeight),
		);
}

type Projection = (i: number) => readonly [number, number];

// The top faces are parallel in the orthographic camera. In the default
// oblique view, reserve the strip of a tile that a taller front row hides.
export function blockLabels(
	ctx: CanvasRenderingContext2D,
	frame: Frame,
	heights: number[],
	fills: number[],
	anchor: Projection,
	width: number,
	height: number,
	view: { pitch: number; yaw: number },
	across: number,
	down: number,
	elevation: number,
	font: string,
	selected: number,
	obscured: (x: number, y: number, w: number, h: number) => boolean,
) {
	const yaw = Math.atan2(Math.sin(view.yaw), Math.cos(view.yaw));
	if (view.pitch < 0.24 || Math.abs(yaw) > 0.52) return;
	const { cells } = frame;
	const skew = Math.abs(Math.tan(yaw));
	const cost = Math.cos(yaw);
	const pitch = Math.sin(view.pitch);
	const tilt = Math.cos(view.pitch) * elevation;
	// Identify isolated gaps (e.g. a missing human reference) on the base.
	// During replay leave room for the next wave of blocks instead.
	const labelGaps =
		!frame.playing && cells.filter((c) => c.value === null).length <= cells.length / 10;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	for (let i = 0; i < cells.length; i++) {
		const c = cells[i]!,
			top = heights[i]!;
		if (i === selected || (c.value === null ? !labelGaps : !top)) continue;
		const w = c.w * across,
			h = c.h * down * pitch;
		if (w < 23 || h < 12) continue;
		const [x, y] = anchor(i);
		if (x < 0 || x > width || y + h / 2 < 0 || y - h / 2 > height) continue;
		let obstruction = 0;
		if (tilt > 0.01) {
			for (let j = 0; j < cells.length; j++) {
				const b = cells[j]!;
				const rise = heights[j]! - top;
				if (
					rise <= 0 ||
					b.y < c.y + c.h - 1e-7 ||
					b.x >= c.x + c.w * 0.97 ||
					b.x + b.w <= c.x + c.w * 0.03
				)
					continue;
				obstruction = Math.max(obstruction, rise * tilt * cost - (b.y - c.y - c.h) * down * pitch);
			}
		}
		const roomY = h - obstruction - w * skew * pitch * 0.7 - 1.6;
		if (roomY < 10) continue;
		const cx = x + (Math.sin(yaw) * obstruction) / (2 * pitch);
		const cy = y - (cost * obstruction) / 2;
		const roomX = w * cost - (Math.min(roomY, 48) * skew) / pitch - (w < 53 ? 3 : 6);
		if (roomX < 19 || cy < 2 || cy > height - 2) continue;
		const estimated = c.status === "estimated";
		const level = c.value === null ? 0.5 : levelFor(c.value, frame.delta);
		const ink =
			estimated && !c.pair
				? "#392c4b"
				: level > 0.5
					? "#793212"
					: level < 0.5
						? "#073f39"
						: "#20383a";
		const value =
			(estimated && !/^[≈~]/.test(c.display) ? "≈" : "") + c.display.replace(/ pp$/, "");
		const rows = c.pair && roomX > 78 && roomY >= 34 ? (roomX > 90 && roomY >= 49 ? 4 : 3) : 2;
		const size = Math.min(22, Math.max(10, roomX * 0.155), Math.max(10, roomY / (rows + 0.12)));
		const title = Math.min(16, Math.max(9.2, size * 0.84));
		const small = Math.min(13, Math.max(9.4, title * 0.78));
		const scoreH = size * 1.1,
			nameH = title * 1.13,
			subH = small * 1.19;
		const nameFits = roomY >= scoreH + nameH - 1.2 && roomX >= 25;
		const showPair = nameFits && c.pair && roomY >= scoreH + nameH + subH && roomX > 78;
		const groupFits = nameFits && roomY >= scoreH + nameH + (showPair ? 2 : 1) * subH && roomX > 90;
		const titles = nameFits ? [c.name] : [];
		// A taller tile often has room for a whole name on two short lines.
		if (nameFits && !showPair && !groupFits && roomY >= scoreH + nameH * 2) {
			ctx.font = "710 " + title + "px " + font;
			if (ctx.measureText(c.name).width > roomX * 1.14) {
				const chars = Array.from(c.name);
				const mid = Math.ceil(chars.length / 2);
				const at = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c.name)
					? mid
					: c.name.lastIndexOf(" ", mid + 2);
				if (at > 0 && ctx.measureText(chars.slice(0, at).join("")).width <= roomX * 1.19) {
					titles.splice(
						0,
						1,
						chars.slice(0, at).join("").trimEnd(),
						chars.slice(at).join("").trimStart(),
					);
				}
			}
		}
		const lines = titles.length * nameH + scoreH + (showPair ? subH : 0) + (groupFits ? subH : 0);
		if (obscured(cx, cy, roomX, lines)) continue;
		let pen = cy - lines / 2;
		function write(
			label: string,
			size: number,
			line: number,
			weight: number,
			color: string,
			trim = false,
		) {
			ctx.font = weight + " " + size + "px " + font;
			ctx.fillStyle = color;
			if (trim && ctx.measureText(label).width > roomX * 1.18) {
				let end = Math.min(label.length, Math.ceil((roomX * 2) / size));
				while (end > 1 && ctx.measureText(label.slice(0, end) + "…").width > roomX) end--;
				label = label.slice(0, end).trimEnd() + "…";
			}
			ctx.fillText(label, cx, pen + line * 0.49, roomX);
			pen += line;
		}
		if (c.value !== null) ctx.globalAlpha = ease((fills[i]! - 0.55) / 0.42);
		if (groupFits) {
			const year = c.year && !c.group.includes(c.year) ? " · " + c.year : "";
			write(c.group + year, small, subH, 520, "#37504d", true);
		}
		for (const titleLine of titles) write(titleLine, title, nameH, 710, "#192e31", true);
		const inline = !nameFits && roomX >= 78 && c.name.length <= 8;
		write(inline ? c.name + "  " + value : value, size, scoreH, 795, ink);
		if (showPair) write(c.pair!, small, subH, 550, "#2e453e");
		ctx.globalAlpha = 1;
	}
}
