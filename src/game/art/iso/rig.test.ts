import { describe, expect, it } from 'vitest';
import { POSE_ANIMATION, POSES, poseFor } from '../../visual/rules';
import { CARGO_GOODS, FACINGS, HEAD_R, STRIDE_TILES, facingOf, figureDetail, hatFor, paintedFacing, projectPoint, rigFor, strideFrame, type V3 } from './rig';

const frames = POSES.flatMap((p) => Array.from({ length: POSE_ANIMATION[p].frames }, (_, f) => [p, f] as const));

describe('figure facing', () => {
  it('turns tile movement into one of eight screen facings', () => {
    // +x+y is straight down the screen (towards the camera), +x−y is screen right.
    expect(facingOf(1, 1)).toBe(0); // S
    expect(facingOf(1, 0)).toBe(1); // SE
    expect(facingOf(1, -1)).toBe(2); // E
    expect(facingOf(0, -1)).toBe(3); // NE
    expect(facingOf(-1, -1)).toBe(4); // N
    expect(facingOf(-1, 0)).toBe(5); // NW
    expect(facingOf(-1, 1)).toBe(6); // W
    expect(facingOf(0, 1)).toBe(7); // SW
  });

  it('paints five facings and mirrors the other three', () => {
    const cols = Array.from({ length: FACINGS }, (_, f) => paintedFacing(f));
    expect(cols.map((c) => c.column)).toEqual([0, 1, 2, 3, 4, 3, 2, 1]);
    expect(cols.map((c) => c.flip)).toEqual([false, false, false, false, false, true, true, true]);
  });

  it('projects forward towards the facing and up the screen for height', () => {
    const fwd: V3 = { s: 0, f: 10, z: 0 };
    expect(projectPoint(fwd, 0).y).toBeGreaterThan(0); // facing the camera: forward is down the screen
    expect(projectPoint(fwd, 0).depth).toBeGreaterThan(0);
    expect(projectPoint(fwd, 2).x).toBeGreaterThan(9); // facing east: forward is screen right
    expect(projectPoint(fwd, 4).y).toBeLessThan(0); // facing away
    expect(projectPoint({ s: 0, f: 0, z: 10 }, 3).y).toBeCloseTo(-10 * Math.cos(Math.PI / 6));
    // The right hand is on screen-left when facing the camera, nearer the camera when facing east.
    expect(projectPoint({ s: 5, f: 0, z: 0 }, 0).x).toBeLessThan(0);
    expect(projectPoint({ s: 5, f: 0, z: 0 }, 2).depth).toBeGreaterThan(0);
  });
});

describe('figure rig', () => {
  it('keeps standing figures on the ground and lying figures low', () => {
    for (const [pose, f] of frames) {
      const r = rigFor(pose, f);
      const feet = Math.min(r.footL.z, r.footR.z);
      if (r.lying) {
        for (const k of ['head', 'chest', 'pelvis', 'footL', 'footR'] as const) expect(r[k].z).toBeLessThan(6);
      } else if (pose === 'play' && f === 0) {
        expect(feet).toBeGreaterThan(2); // the jump
      } else {
        expect(feet).toBeLessThan(1.6);
        expect(r.head.z).toBeGreaterThan(24);
      }
    }
    expect(rigFor('rest', 0).lying).toBe(true);
    expect(rigFor('sick', 0).lying).toBe(true);
  });

  it('strides: the feet swap between walk frames', () => {
    const a = rigFor('walk', 1);
    const b = rigFor('walk', 3);
    expect(a.footL.f).toBeGreaterThan(a.footR.f);
    expect(b.footR.f).toBeGreaterThan(b.footL.f);
    // Arms swing against the legs.
    expect(a.handR.f).toBeGreaterThan(a.handL.f);
  });

  it('lifts the advancing foot while the other holds ground in the eight-frame gait', () => {
    for (const pose of ['walk', 'carry'] as const) {
      const left = rigFor(pose, 0, 8);
      const right = rigFor(pose, 4, 8);
      expect(left.footL.z).toBeGreaterThan(left.footR.z);
      expect(right.footR.z).toBeGreaterThan(right.footL.z);
      for (let f = 0; f < 8; f++) {
        const frame = rigFor(pose, f, 8);
        expect(Math.min(frame.footL.z, frame.footR.z)).toBeCloseTo(0.9);
      }
    }
  });

  it('holds the tool of the task', () => {
    const tool = (p: (typeof POSES)[number], f = 0) => rigFor(p, f).tool?.kind ?? null;
    expect(tool('chop')).toBe('axe');
    expect(tool('mine')).toBe('pick');
    expect(tool('farm')).toBe('hoe');
    expect(tool('build')).toBe('hammer');
    expect(tool('eat')).toBe('bowl');
    expect(tool('study')).toBe('book');
    expect(tool('gather')).toBe('basket');
    expect(tool('walk')).toBeNull();
    // The swing: raised over the head, then down at the work.
    expect(rigFor('chop', 0).tool!.to.z).toBeGreaterThan(rigFor('chop', 0).head.z);
    expect(rigFor('chop', 1).tool!.to.z).toBeLessThan(10);
  });

  it('carries the load on the shoulder, clear of the head', () => {
    for (let f = 0; f < POSE_ANIMATION.carry.frames; f++) {
      const r = rigFor('carry', f);
      expect(r.cargo).not.toBeNull();
      const { from, to, width } = r.cargo!;
      // Distance from the head's centre to the load's axis.
      const d = { s: to.s - from.s, f: to.f - from.f, z: to.z - from.z };
      const t = Math.max(0, Math.min(1, ((r.head.s - from.s) * d.s + (r.head.f - from.f) * d.f + (r.head.z - from.z) * d.z) / (d.s * d.s + d.f * d.f + d.z * d.z)));
      const gap = Math.hypot(from.s + d.s * t - r.head.s, from.f + d.f * t - r.head.f, from.z + d.z * t - r.head.z);
      expect(gap).toBeGreaterThan(HEAD_R + width / 2);
      expect(Math.min(r.footL.z, r.footR.z)).toBeLessThan(1.6);
    }
    expect(rigFor('walk', 0).cargo).toBeNull();
    expect(CARGO_GOODS).toEqual(['food', 'wood', 'stone', 'tools', 'firewood', 'remains']);
  });
});

describe('figure animation', () => {
  it('strides by distance walked, not time, so feet never slide', () => {
    expect(strideFrame(0, 4)).toBe(0);
    expect(strideFrame(STRIDE_TILES * 1.01, 4)).toBe(1);
    expect(strideFrame(STRIDE_TILES * 3.5, 4)).toBe(3);
    expect(strideFrame(STRIDE_TILES * 4.2, 4)).toBe(0);
    // A full cycle (two steps) covers well under a tile.
    expect(STRIDE_TILES * 4).toBeLessThan(1);
  });

  it('simplifies figures that are small on screen', () => {
    expect(figureDetail(30)).toBe('full');
    expect(figureDetail(8)).toBe('simple');
  });

  it('shows the actual task: a load only when carrying, a stoop when setting it down', () => {
    expect(poseFor({ activity: 'carrying', phase: 'to_storage', carrying: true, sick: false }, true)).toBe('carry');
    expect(poseFor({ activity: 'walking', phase: 'to_target', carrying: false, sick: false }, true)).toBe('walk');
    expect(poseFor({ activity: 'depositing', phase: 'depositing', carrying: true, sick: false }, false)).toBe('gather');
  });
});

describe('occupational dress', () => {
  it('gives trades their headwear and leaves settlers bareheaded', () => {
    expect(hatFor('farmer')?.kind).toBe('brim');
    expect(hatFor('woodcutter')?.kind).toBe('hood');
    expect(hatFor('builder')?.kind).toBe('cap');
    expect(hatFor('settler')).toBeNull();
  });
});
