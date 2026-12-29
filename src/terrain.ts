// Signed percentage of the projected map width. Zero aligns the two centers.
export const maxOffset = 110;

export type Cell = {
	key: string;
	name: string;
	group: string;
	x: number;
	y: number;
	w: number;
	h: number;
	value: number | null;
	display: string;
	year?: string;
	pair?: string;
	status: "measured" | "estimated" | "unknown";
};
export type Frame = {
	cells: Cell[];
	basis?: "snapshot" | "timeline";
	plane: boolean;
	separation: number;
	offset: number;
	baseOnly: boolean;
	mode: "terrain" | "contours" | "columns";
	delta: boolean;
	reference: number | null;
	referenceLabel: string;
	arrivalLabel?: { date: string; measured: string; estimated: string };
	meanPlane?: boolean;
	id: string;
	locale: string;
	strict: boolean;
	selected?: number;
	smooth?: boolean;
	playing?: boolean;
	overhead?: boolean;
};
