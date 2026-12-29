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
	status: "measured" | "estimated" | "unknown";
};
export type Frame = {
	cells: Cell[];
	basis?: "snapshot" | "timeline";
	plane: boolean;
	separation: number;
	baseOnly: boolean;
	mode: "terrain" | "contours" | "columns";
	delta: boolean;
	reference: number | null;
	referenceLabel: string;
	id: string;
	locale: string;
	strict: boolean;
	selected?: number;
};
