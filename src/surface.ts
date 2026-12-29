import { ease } from "./replay";

// After the first tiles appear, the upper relief opens around
// its own reference height, so the layer gap never becomes part of a score.
export const terrainIntroMs = 1920;

export function opening(part: number) {
	return {
		blocks: Math.min(1, part / 0.74),
		plane: ease((part - 0.16) / 0.34),
		reveal: Math.min(1, Math.max(0, (part - 0.25) / 0.75)),
	};
}

export function reliefTransform(progress: number, reference: number, scale: number, gap: number) {
	const amount = ease((progress - 0.06) / 0.94);
	return {
		scale: scale * amount,
		offset: gap + reference * scale * (1 - amount),
	};
}

export const baseShader = `
varying vec2 coord;
uniform sampler2D board;
uniform sampler2D pendingBoard;
uniform float phase;
void main(){
  gl_FragColor=mix(texture2D(board,coord),texture2D(pendingBoard,coord),phase);
  #include <colorspace_fragment>
}`;

// Reveal the surface from the center with a narrow penumbra and a bright
// leading contour. Coverage remains the final mask, including in strict mode.
export const unfold = `
  if(!contours){
    float radius=length(uv-.5)*1.414214;
    float wave=reveal*1.32-radius*.84;
    float exposed=smoothstep(.0,.33,wave);
    float edge=smoothstep(.01,.13,wave)*(1.-smoothstep(.13,.41,wave));
    float moving=smoothstep(.01,.15,change)*known;
    float incoming=max(.64*moving,nextMask-oldMask)*4.*phase*(1.-phase);
    float glint=max(edge,incoming);
    ink=mix(ink,vec3(1.,.95,.72),glint*(.22+.73*level));
    alpha*=max(exposed,edge*level);
  }
`;
