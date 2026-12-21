// Lanternhall's plan (the dark rework, Dec 5; docs/tinywood/hall.md): where the hall's dressing and its folk stand.
// Plain numbers, no three.js: hall-dress.js builds from them, elf-folk-npcs.js walks by them. World metres (x, z);
// +z is south, yaw 0 faces +z. Daniel may move any of these.

// the silver lanterns' light and the beacons' (linear rgb about [0.62, 0.8, 1.0]; STORY-gloam.md section 6)
export const SILVER = { hex: '#cee7ff', lin: [0.62, 0.8, 1.0], flameHex: '#e4f2ff' };

// the pointed arches over the three open paths into the green: a point on each path and the path's direction there
export const ARCHES = [
  { id: 'west', x: 10.3, z: 14.97, dx: -4.2, dz: 1.4 }, // the dock path
  { id: 'north', x: 13.04, z: 8.84, dx: -2.4, dz: -5.4 }, // the ring path
  { id: 'east', x: 25.3, z: 12.39, dx: 4.2, dz: -1.8 }, // the anthill path
];
export const ARCH = { half: 1.38, apex: 4.4, shoulder: 2.3 };

// the barricade across the south path (the path runs north to south at x 14.6): a long run of stakes from the west
// and a short stub against the puffball storehouse (which closes the east side), a walkable gap between them on the
// path. z: the line; runs: [x0, x1]
export const BARRICADE = { z: 22.9, runs: [[10.2, 14.0], [15.35, 16.05]], gap: [14.0, 15.35], out: 1 /* stakes point +z */ };

// the great lantern on the green
export const GREAT = { x: 15.0, z: 16.0, post: 4.7, glass: 5.45 };

// the dead under their cloaks (x, z, yaw, length, cloak tone 0..2) and the wounded on pallets on the green
export const BODIES = [
  [16.5, 16.3, -0.55, 1.0, 0], [17.3, 16.85, -0.68, 0.96, 1], [18.15, 17.3, -0.5, 1.04, 2], [13.9, 10.8, 0.9, 0.72, 1],
  [12.3, 12.3, 1.2, 1.0, 0], [12.7, 24.1, 1.25, 1.0, 2],
];
// (on the open west side of the green, by the home's door lantern: the play camera cannot see the ground at the
// hall's own door under the parasol's cap, and the moths round the green's east lantern hide what lies there)
export const PALLETS = [[13.0, 16.0, -0.6], [13.9, 16.95, -0.7]];
export const CRATE = { x: 14.2, z: 13.9 };

// blood drag marks: from where someone fell to where they were hauled off (a line of smears)
export const DRAGS = [
  { from: [14.4, 14.9], to: [10.9, 15.0], w: 0.34 }, // out under the west arch
  { from: [14.55, 17.3], to: [14.75, 22.6], w: 0.3 }, // down the south path to the barricade's gap
  { from: [14.6, 23.4], to: [14.3, 26.4], w: 0.36 }, // and on beyond it
  { from: [16.6, 12.2], to: [14.0, 9.6], w: 0.26 }, // north
];

// where the folk keep (elf-folk-npcs.js). The wardens: the first two stand at the west side of the barricade's gap (the
// puffball hides its east side from the play camera); three and four (shown
// when the story saves more) stand at the west and north arches.
export const WARDEN_POSTS = [
  { x: 13.0, z: 22.15, ry: 0.15 }, { x: 13.85, z: 21.95, ry: -0.1 },
  { x: 11.0, z: 13.75, ry: -1.35 }, { x: 14.25, z: 9.9, ry: 2.85 },
];
export const POSTS = {
  wick: { x: 15.95, z: 15.1 }, // beside the great lantern
  pipLookout: { x: 10.55, z: 22.15, ry: 0.1 }, // behind the barricade's long run, west of where the archer starts (11.9, 22.3)
  pipHide: { x: 13.0, z: 17.5 }, // against the home's wall
};
