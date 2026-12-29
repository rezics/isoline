import { expect, it } from "vitest";
import { containingCell, interpolate, lattice, regions, sameLayout } from "../src/relief";
import { cellPaint } from "../src/palette";

const layout = [
	{ x: 0, y: 0, w: 0.2, h: 1, value: -0.4, status: "measured" },
	{ x: 0.2, y: 0, w: 0.8, h: 0.3, value: 0.9, status: "estimated" },
	{ x: 0.2, y: 0.3, w: 0.8, h: 0.7, value: null, status: "unknown" },
] as const;

it("addresses unequal rectangles, including shared and outer edges", () => {
	expect(containingCell(layout, 0.19, 0.8)).toBe(0);
	expect(containingCell(layout, 0.2, 0.1)).toBe(1);
	expect(containingCell(layout, 0.9, 0.3)).toBe(2);
	expect(containingCell(layout, 1, 1)).toBe(2);
	expect(containingCell(layout, 1.01, 1)).toBe(-1);
	expect(
		sameLayout(
			layout,
			layout.map((c) => ({ ...c, value: 0 })),
		),
	).toBe(true);
	expect(sameLayout(layout, layout.slice(1))).toBe(false);
});
it("places every center at its actual height and bounds visual bridges", () => {
	const mesh = lattice(layout, 16, 9);
	const values = interpolate(mesh, layout, false)!;
	expect(mesh.u[mesh.first]).toBeCloseTo(0.1);
	expect(mesh.v[mesh.first + 1]).toBeCloseTo(0.15);
	expect(values[mesh.first]).toBeCloseTo(-0.4);
	expect(values[mesh.first + 1]).toBeCloseTo(0.9);
	expect(Math.min(...values)).toBeCloseTo(-0.4);
	expect(Math.max(...values)).toBeCloseTo(0.9);
	expect(layout[2].value).toBeNull();
	const strict = interpolate(mesh, layout, true)!;
	expect(new Set(strict).size).toBe(1);
	expect(strict[0]).toBeCloseTo(-0.4);
	expect(
		interpolate(
			mesh,
			layout.map((c) => ({ ...c, value: null })),
			false,
		),
	).toBeNull();
});
it("keeps dense irregular centers without overlapping faces or holes", () => {
	const cells = Array.from({ length: 1000 }, (_, i) => ({
		x: (i % 40) / 40,
		y: Math.floor(i / 40) / 25,
		w: 1 / 40,
		h: 1 / 25,
	}));
	const { u, v, indices, first } = lattice(cells, 11, 7);
	expect(new Set(indices).size).toBe(first + cells.length);
	let area = 0;
	for (let i = 0; i < indices.length; i += 3) {
		const a = indices[i]!,
			b = indices[i + 1]!,
			c = indices[i + 2]!;
		const twice = (v[b]! - v[a]!) * (u[c]! - u[a]!) - (v[c]! - v[a]!) * (u[b]! - u[a]!);
		expect(twice).toBeGreaterThan(-1e-8);
		area += twice / 2;
	}
	expect(area).toBeCloseTo(1, 5);
});
it("keeps estimates exact at their own anchor and lowers their weight between anchors", () => {
	const cells = [
		{ x: 0, y: 0, w: 0.5, h: 1, status: "measured", value: 0 },
		{ x: 0.5, y: 0, w: 0.5, h: 1, status: "estimated", value: 1 },
	] as const;
	const mesh = lattice(cells, 10, 8);
	const h = interpolate(mesh, cells, false)!;
	expect(h[mesh.first]).toBe(0);
	expect(h[mesh.first + 1]).toBe(1);
	expect(h[5]).toBeGreaterThan(0);
	expect(h[5]).toBeLessThan(0.5);
	expect(new Set(interpolate(mesh, cells, true))).toEqual(new Set([0]));
	expect(
		interpolate(
			mesh,
			cells.map((c) => ({ ...c, status: "estimated" })),
			true,
		),
	).toBeNull();
});
it("softens dense estimate fields without moving measured anchors or editing reported values", () => {
	const cells = Array.from({ length: 100 }, (_, i) => ({
		x: (i % 10) / 10,
		y: Math.floor(i / 10) / 10,
		w: 0.1,
		h: 0.1,
		status: i === 0 ? ("measured" as const) : ("estimated" as const),
		value: i === 0 ? 0.9 : i === 55 ? 1 : 0.2,
	}));
	const mesh = lattice(cells, 50, 50);
	const h = interpolate(mesh, cells, false)!;
	expect(h[mesh.first]).toBeCloseTo(0.9);
	expect(h[mesh.first + 55]).toBeLessThan(1);
	expect(h[mesh.first + 55]).toBeGreaterThan(0.2);
	expect(cells[55]!.value).toBe(1);
	expect(Math.min(...h)).toBeGreaterThanOrEqual(0.2);
	expect(Math.max(...h)).toBeLessThanOrEqual(1);
});
it("retains low estimates on sparse dates even on a large layout", () => {
	const cells = Array.from({ length: 256 }, (_, i) => ({
		x: (i % 16) / 16,
		y: Math.floor(i / 16) / 16,
		w: 1 / 16,
		h: 1 / 16,
		status: i < 53 ? ("estimated" as const) : ("unknown" as const),
		value: i === 20 ? 0.125 : i < 53 ? 0.95 : null,
	}));
	const mesh = lattice(cells, 32, 32);
	const h = interpolate(mesh, cells, false)!;
	expect(h[mesh.first + 20]).toBeCloseTo(0.125);
	expect(h[mesh.first + 21]).toBeCloseTo(0.95);
	expect(interpolate(mesh, cells, true)).toBeNull();
});
it("summarizes tiled regions without labeling disconnected groups", () => {
	const cells = Array.from({ length: 8 }, (_, i) => ({
		x: (i % 4) / 4,
		y: Math.floor(i / 4) / 2,
		w: 1 / 4,
		h: 1 / 2,
		group: i < 4 ? "History" : "Mathematics",
	}));
	expect(regions(cells)).toEqual([
		{ name: "History", x: 0, y: 0, w: 1, h: 0.5 },
		{ name: "Mathematics", x: 0, y: 0.5, w: 1, h: 0.5 },
	]);
	expect(
		regions(cells.map((c, i) => ({ ...c, group: i % 2 ? "History" : "Mathematics" }))),
	).toEqual([]);
});
it("keeps missing, estimated and observed zero distinct", () => {
	const zero = cellPaint(0, "measured");
	expect(zero.fill).not.toBe(cellPaint(0, "estimated").fill);
	expect(zero.fill).not.toBe(cellPaint(null, "unknown").fill);
	expect(cellPaint(0, "measured", true)).toEqual(cellPaint(0.5, "measured"));
});
