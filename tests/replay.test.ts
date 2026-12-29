import { expect, it } from "vitest";
import { InstancedMesh, Matrix4 } from "three";
import { blockColor } from "../src/palette";
import { blockGeometry, blockMaterial, blockState, placeBlocks } from "../src/blocks";
import { arrival, between, duration, ease, intervalCells } from "../src/replay";
import type { Cell } from "../src/terrain";
import { opening, reliefTransform } from "../src/surface";

it("keeps motion bounded, including leap days, adjacent records and long gaps", () => {
	expect([-1, 0, 0.5, 1, 2].map(ease)).toEqual([0, 0, 0.5, 1, 1]);
	const first = "2024-02-28",
		last = "2024-03-01";
	expect(between(first, last, 0.5)).toBe("2024-02-29");
	expect(between(first, last, 1)).toBe(last);
	expect(duration(first, "2024-02-29")).toBeLessThan(duration(first, last));
	expect(duration(first, "2034-01-01")).toBeLessThan(2000);
	const left = { x: 0, y: 0, w: 0.2, h: 0.2 },
		right = { ...left, x: 0.8, y: 0.8 };
	expect(arrival(left, 0)).toBe(0);
	expect(arrival(left, 0.5)).toBeGreaterThan(arrival(right, 0.5));
	expect(arrival(right, 1)).toBe(1);
	expect(arrival(right, 0.5, 0)).toBe(0.5);
});

it("raises a true zero above the base and never manufactures a score from a transition", () => {
	const first: Cell = {
		key: "a",
		name: "First",
		group: "tasks",
		x: 0,
		y: 0,
		w: 0.5,
		h: 1,
		status: "measured",
		value: 0,
		display: "0%",
	};
	const gap: Cell = { ...first, key: "b", x: 0.5, status: "unknown", value: null, display: "—" };
	const cells = [first, gap],
		frame = { strict: false, delta: false };
	const end: Cell[] = [
		{ ...first, value: 1, display: "100%" },
		{ ...gap, value: 0.4, status: "estimated", display: "40%" },
	];
	const before = blockState(frame, cells),
		after = blockState(frame, end);
	expect(before[0]!.height).toBeGreaterThan(0);
	expect(before[1]).toBeNull();
	expect(blockState({ ...frame, strict: true }, end)[1]).toBeNull();
	const indices: number[] = [],
		heights: number[] = [];
	const mesh = new InstancedMesh(blockGeometry(2), blockMaterial(), 2);
	const paint = (t: number) => placeBlocks(mesh, cells, 10, 5, indices, heights, before, after, t);
	paint(0);
	expect(indices).toEqual([0]);
	paint(0.5);
	expect(indices).toEqual([0, 1]);
	expect(heights[0]).toBeCloseTo((before[0]!.height + after[0]!.height) / 2);
	expect(heights[1]).toBeCloseTo(after[1]!.height);
	expect(mesh.geometry.getAttribute("fill").getX(0)).toBe(1);
	expect(mesh.geometry.getAttribute("fill").getX(1)).toBeCloseTo(0.5);
	const matrix = new Matrix4();
	mesh.getMatrixAt(1, matrix);
	expect(matrix.elements[13]).toBeCloseTo(matrix.elements[5] / 2);
	expect(cells.map((c) => c.value)).toEqual([0, null]);
	expect(cells.map((c) => c.display)).toEqual(["0%", "—"]);
	paint(1);
	expect(heights).toEqual(after.map((b) => b!.height));
	expect(mesh.geometry.getAttribute("estimated").getX(1)).toBe(1);
	expect(blockColor(0.5, false)).toEqual([249, 247, 232]);
	expect(blockColor(0.4, false)[0]).toBeLessThan(blockColor(0.4, false)[1]!);
	expect(blockColor(0.6, false)[0]).toBeGreaterThan(blockColor(0.6, false)[1]!);
});

it("keeps future cells empty and fills them on their own date, including the last record", () => {
	const cell: Cell = {
		key: "a",
		name: "A",
		group: "group",
		x: 0,
		y: 0,
		w: 0.5,
		h: 1,
		status: "measured",
		value: 0.2,
		display: "20%",
	};
	const missing: Cell = { ...cell, key: "b", x: 0.5, value: null, status: "unknown", display: "—" };
	const first = [cell, missing];
	const last: Cell[] = [
		{ ...cell, value: 0.3, display: "30%" },
		{ ...missing, value: 0, status: "measured", display: "0%" },
	];
	const changing = intervalCells(first, last);
	expect(changing.start).toBe(first);
	expect(changing.added).toEqual([false, false]);
	expect(changing.end.map((c) => c.value)).toEqual([0.3, null]);
	const arrived = intervalCells(last, last, first);
	expect(arrived.start.map((c) => c.value)).toEqual([0.3, null]);
	expect(arrived.end).toBe(last);
	expect(arrived.added).toEqual([false, true]);
	const blocks = blockState({ delta: false, strict: false }, last);
	const mesh = new InstancedMesh(blockGeometry(2), blockMaterial(), 2);
	const indices: number[] = [],
		heights: number[] = [],
		fills: number[] = [];
	const paint = (t: number) =>
		placeBlocks(mesh, last, 10, 5, indices, heights, blocks, blocks, t, arrived.added, fills);
	paint(0);
	expect(indices).toEqual([0]);
	const settled = new Matrix4();
	mesh.getMatrixAt(0, settled);
	paint(0.5);
	expect(fills).toEqual([1, 0.5]);
	expect(heights[1]).toBe(blocks[1]!.height);
	const atHalf = new Matrix4();
	mesh.getMatrixAt(0, atHalf);
	expect(atHalf).toEqual(settled);
	paint(1);
	expect(fills).toEqual([1, 1]);
	expect(first[1]!.value).toBeNull();
	expect(last[1]!.value).toBe(0);
});

it("reveals the blocks before the upper relief opens", () => {
	expect(opening(0)).toEqual({ blocks: 0, plane: 0, reveal: 0 });
	const first = opening(0.15);
	expect(first.blocks).toBeGreaterThan(0);
	expect(first.plane).toBe(0);
	expect(first.reveal).toBe(0);
	const middle = opening(0.55);
	expect(middle.plane).toBe(1);
	expect(middle.blocks).toBeGreaterThan(middle.reveal);
	expect(middle.reveal).toBeGreaterThan(0);
	expect(opening(0.75).blocks).toBe(1);
	expect(opening(1)).toEqual({ blocks: 1, plane: 1, reveal: 1 });
});

it("forms peaks and valleys around the same reference, even when the layer gap changes", () => {
	for (const gap of [2, 4, 10]) {
		const reference = 2,
			scale = 0.8,
			plane = gap + reference * scale;
		const altitude = (progress: number, height: number) => {
			const pose = reliefTransform(progress, reference, scale, gap);
			return pose.offset + height * pose.scale;
		};
		expect(altitude(0, 0)).toBeCloseTo(plane);
		expect(altitude(0, 4)).toBeCloseTo(plane);
		for (const progress of [0.2, 0.5, 0.9]) {
			expect(altitude(progress, reference)).toBeCloseTo(plane);
			expect(altitude(progress, 4)).toBeGreaterThan(plane);
			expect(altitude(progress, 4)).toBeLessThan(gap + 4 * scale);
			expect(altitude(progress, 0)).toBeLessThan(plane);
			expect(altitude(progress, 0)).toBeGreaterThan(gap);
		}
		expect(altitude(1, 0)).toBe(gap);
		expect(altitude(1, 4)).toBeCloseTo(gap + 4 * scale);
	}
});
