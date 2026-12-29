// All coordinates are fractions of the base. These samples are for the GPU only.
// The original cell is the authority for inspection, rankings and export.
type Rect = { x: number; y: number; w: number; h: number };
type Sample = Rect & { value: number | null; status: "measured" | "estimated" | "unknown" };

export function containingCell(cells: readonly Rect[], u: number, v: number): number {
	if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return -1;
	// Treat interior boundaries as half open. A single rounded coordinate from an
	// upstream rectangle can otherwise leave a one-pixel crack between neighbors.
	const inside = (c: Rect, eps: number) =>
		u >= c.x - eps && v >= c.y - eps && u < c.x + c.w + eps && v < c.y + c.h + eps;
	const index = cells.findIndex((c) => inside(c, 0));
	return index < 0 ? cells.findIndex((c) => inside(c, 1e-8)) : index;
}

export function sameLayout(a: readonly Rect[], b: readonly Rect[]) {
	return (
		a.length === b.length &&
		a.every((c, i) => {
			const d = b[i]!;
			return c.x === d.x && c.y === d.y && c.w === d.w && c.h === d.h;
		})
	);
}

// Attach a vertex to *every* sample location, including narrow treemap leaves.
// Place internal grid lines in gaps between centers so no anchor can form a
// T-junction on an edge shared by two grid squares.
function axis(centers: number[], n: number) {
	const points = Array.from({ length: n + 1 }, (_, i) => i / n);
	const bins = points.map(() => [] as number[]);
	for (const c of centers) bins[Math.round(c * n)]!.push(c);
	for (let i = 1; i < n; i++) {
		const cut = points[i]!;
		const near = bins[i]!.filter((c) => Math.abs(c - cut) < 0.32 / n);
		if (!near.length) continue;
		const gaps = [cut - 0.32 / n, ...near.sort((a, b) => a - b), cut + 0.32 / n];
		let largest = 0;
		for (let j = 1; j < gaps.length; j++) {
			const gap = gaps[j]! - gaps[j - 1]!;
			if (gap > largest) {
				largest = gap;
				points[i] = (gaps[j]! + gaps[j - 1]!) / 2;
			}
		}
	}
	return points;
}
export function lattice(cells: readonly Rect[], nx: number, ny: number) {
	const cx = cells.map((c) => c.x + c.w / 2),
		cy = cells.map((c) => c.y + c.h / 2);
	const xs = axis(cx, nx),
		ys = axis(cy, ny);
	const u: number[] = [],
		v: number[] = [],
		indices: number[] = [];
	for (const z of ys)
		for (const x of xs) {
			u.push(x);
			v.push(z);
		}
	const first = u.length;
	const buckets = new Map<number, number[]>();
	for (let i = 0; i < cells.length; i++) {
		const x = cx[i]!,
			y = cy[i]!;
		const slot = (ys.findIndex((t) => t > y) - 1) * (nx + 1) + xs.findIndex((t) => t > x) - 1;
		const anchors = buckets.get(slot) ?? [];
		anchors.push(first + i);
		buckets.set(slot, anchors);
		u.push(x);
		v.push(y);
	}
	// Clockwise winding in (x,z) points up in world space.
	const side = (a: number, b: number, c: number) =>
		(u[b]! - u[a]!) * (v[c]! - v[a]!) - (v[b]! - v[a]!) * (u[c]! - u[a]!);
	for (let y = 0; y < ny; y++)
		for (let x = 0; x < nx; x++) {
			const a = y * (nx + 1) + x,
				b = a + nx + 1;
			const anchors = buckets.get(a);
			if (!anchors) {
				indices.push(a, b, a + 1, a + 1, b, b + 1);
				continue;
			}
			const root = anchors[0]!;
			let faces = [a, b, root, b, b + 1, root, b + 1, a + 1, root, a + 1, a, root];
			// Multiple very small leaves may share a regular grid square. When
			// inserting on an internal edge, split *both* adjoining triangles.
			for (let i = 1; i < anchors.length; i++) {
				const p = anchors[i]!,
					next: number[] = [];
				for (let q = 0; q < faces.length; q += 3) {
					const j = faces[q]!,
						k = faces[q + 1]!,
						l = faces[q + 2]!;
					const ab = side(j, k, p),
						bc = side(k, l, p),
						ca = side(l, j, p);
					if (Math.max(ab, bc, ca) > 1e-14) {
						next.push(j, k, l);
						continue;
					}
					if (ab < -1e-14) next.push(j, k, p);
					if (bc < -1e-14) next.push(k, l, p);
					if (ca < -1e-14) next.push(l, j, p);
				}
				faces = next;
			}
			indices.push(...faces);
		}
	return { u: Float32Array.from(u), v: Float32Array.from(v), indices, first };
}
export type Lattice = ReturnType<typeof lattice>;

// Positive inverse-distance weights keep the entire interpolant within the
// range of its available anchors. An estimate has less influence between
// anchors than a measurement. Unknown neighbors contribute no value or weight.
export function interpolate(grid: Lattice, cells: readonly Sample[], strict: boolean) {
	const n = cells.length;
	const xs = new Float64Array(n),
		ys = new Float64Array(n);
	const strength = new Float64Array(n),
		radius2 = new Float64Array(n),
		values = new Float64Array(n);
	const heights = new Float32Array(grid.u.length);
	let count = 0;
	for (let i = 0; i < n; i++) {
		const c = cells[i]!;
		if (c.value === null || c.status === "unknown" || (strict && c.status === "estimated"))
			continue;
		xs[count] = c.x + c.w / 2;
		ys[count] = c.y + c.h / 2;
		values[count] = c.value;
		strength[count] = Math.sqrt(c.w * c.h) * (c.status === "measured" ? 1 : 0.55);
		if (c.status === "estimated") radius2[count] = c.w * c.h * 0.25;
		heights[grid.first + i] = c.value;
		count++;
	}
	if (!count) return null;
	// Increase smoothing with the number of scored anchors. Empty space
	// should never flatten the few observations on an early map.
	const softness = Math.min(1, Math.max(0, (count - 64) / 96));
	for (let j = 0; j < count; j++) radius2[j] = radius2[j]! * softness * softness;
	for (let p = 0; p < heights.length; p++) {
		const c = cells[p - grid.first];
		if (
			c &&
			c.value !== null &&
			(c.status === "measured" || (!softness && !strict && c.status === "estimated"))
		)
			continue;
		const x = grid.u[p]!,
			y = grid.v[p]!;
		let sum = 0,
			total = 0;
		for (let j = 0; j < count; j++) {
			const dx = x - xs[j]!,
				dy = y - ys[j]!;
			const d2 = dx * dx + dy * dy + radius2[j]! + 1e-14;
			const weight = strength[j]! / (d2 * Math.sqrt(d2));
			sum += weight * values[j]!;
			total += weight;
		}
		heights[p] = sum / total;
	}
	return heights;
}

// Name a region at overview scale only if its members completely tile a
// rectangle. Bounding boxes across unrelated or disconnected groups mislead.
export type Region = Rect & { name: string };
export function regions(cells: readonly (Rect & { group: string })[]): Region[] {
	const groups = new Map<string, Rect[]>();
	for (const c of cells) {
		const bucket = groups.get(c.group) ?? [];
		bucket.push(c);
		groups.set(c.group, bucket);
	}
	const result: Region[] = [];
	for (const [name, group] of groups) {
		if (!name || group.length < 3) continue;
		const x = Math.min(...group.map((c) => c.x)),
			y = Math.min(...group.map((c) => c.y));
		const w = Math.max(...group.map((c) => c.x + c.w)) - x,
			h = Math.max(...group.map((c) => c.y + c.h)) - y;
		if (Math.abs(w * h - group.reduce((a, c) => a + c.w * c.h, 0)) < 1e-7)
			result.push({ name, x, y, w, h });
	}
	return result.length > 1 && result.reduce((a, c) => a + c.w * c.h, 0) > 0.75 ? result : [];
}
