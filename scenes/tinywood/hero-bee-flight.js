import { wrapAngle, clamp, sstep } from '../crypt/hero-kit.js';

// The bee's flight (docs/tinywood/bee.md): it drives the kit's Mover object in place of its walking update, so
// everything the kit, the controls and the other modules read (pos, vel, facing, speed, input, frozen, faceGoal,
// turnVel) stays live. `mover.air` stays null (the kit's idles keep playing while she hovers); the hero sets
// `camY: true` so the follow camera rides her height.
//
// Modes: 'fly' (cruising and hovering), 'landing' (an approach to a perch or the floor, then a soft settle),
// 'landed' (standing on a perch, a cap, the stump's top or the moss; WASD walks a step or two), 'takeoff'.
//
// Heights are the body's centre (`bodyY`, the thorax); `pos.y` is her feet (bind origin), bodyY - BODY.
// - She cruises FLY.cruise over the floor below her: the ground, any world surface under her (the stump's top, the
//   caps, decks, the bridge), the top of any solid she is over, the water's surface.
// - Space (s.keys.signature) climbs, up to FLY.ceiling over the ground (and at least a little over any floor).
//   Released, she eases back to cruise height over what is below.
// - Solids stop her softly (a bump and a wobble): world colliders (the stump only below its `top`; colliders
//   without a top count as tall as the highest surface over their middle, else 1.6 m: low things she flies over)
//   and cap volumes (the buildings module's, when it gives them). Grass and flowers are no solids: she passes
//   through.
// - The rim: past FLY.rimIn inside the clod's edge a gentle push brings her back; never more than FLY.rimOut out.

export const FLY = {
  cruise: 2.5, // body centre over the floor below
  ceiling: 12, // body centre over the ground, at most (never less than cruise + 1.2 over a floor)
  speed: 5.0, // m/s cruising, full input
  dash: 7.6, // m/s with Shift
  accel: 2.6, // momentum (1/s): how fast she reaches the wanted velocity
  brake: 2.0, // easing into a hover when you let go
  turnRate: 6.5, // rad/s at most
  climb: 3.6, // m/s up while Space is held
  sink: 1.8, // m/s at most, easing down to cruise height
  rise: 5.0, // m/s at most up when the floor rises under her
  radius: 0.42, // body radius against solids
  half: 0.33, // half her body's height (vertical overlap with solids)
  rimIn: 3.5, // the rim's push starts this far inside the edge
  rimOut: 3.0, // and she never gets further out than this past it
  lookAhead: 0.45, // seconds of look-ahead for the floor (she rises before a rise, not into it)
  hop: 2.0, // a solid whose top is less than this over the bottom of her body she rises over by herself
  walk: 0.75, // m/s walking when landed
  bodyY: 0.47, // the body centre over her feet (bind)
};

const LOW_TOP = 1.6; // a collider with no top and no surface over it: as tall as this over the ground
const SMALL_R = 0.55; // colliders this small with no top are movers (the heroes' soft colliders): ground level, live

export class Flight {
  /**
   * ctx: the scene's ctx; mover: the kit's Mover (the hero's); o: { onLand, onTakeoff, onBump, caps }
   */
  constructor(ctx, mover, o = {}) {
    this.ctx = ctx;
    this.world = ctx.world;
    this.L = ctx.layout || null;
    this.m = mover;
    this.o = o;
    this.mode = 'fly';
    this.bodyY = 2.5;
    this.vy = 0;
    this.floorY = 0;
    this.groundY = 0;
    this.overWater = false;
    this.climbing = false;
    this.perch = null; // the perch she stands on (landed), or the one she is landing on
    this.land = null; // the landing in progress { x, y, z, perch, phase, t }
    this.lift = null; // the takeoff in progress { t, from }
    this.auto = null; // autopilot (G): { x, z, stop, t, face }
    this.wob = { r: 0, rv: 0, p: 0, pv: 0 }; // wobble springs (roll, pitch)
    this.bank = 0;
    this.tilt = 0;
    this.gust = 0;
    this.gustPrev = 0;
    this.bumpT = 0;
    this.hop = -Infinity; // the height she is rising to, to get over a low thing she flew into
    this.hopT = 0;
    this.walked = 0; // metres walked while landed (the legs' phase)
    this.solids = [];
    this.solidsT = 0;
    this.cache = new WeakMap();
    this.drift = { x: 0, z: 0 };
    this._o = { x: 0, z: 0, nx: 0, nz: 0, hit: null };
    this._wv = { x: 0, y: 0, z: 0 };
  }

  get flying() {
    return this.mode === 'fly' || this.mode === 'takeoff' || (this.mode === 'landing' && this.land?.phase === 'approach');
  }

  // ---- the floor below and the solids ----

  /** the floor under (x, z) for a body at height y: ground, surfaces under her, solid tops under her, water */
  floorAt(x, z, y) {
    const w = this.world;
    let f = w.standHeight(x, z, y - FLY.half - 0.15);
    const lev = this.L?.waterLevelAt?.(x, z);
    if (lev !== null && lev !== undefined && lev > f) f = lev;
    for (const s of this.solids) {
      if (s.y1 > y || s.y1 <= f) continue;
      if (s.c && s.c.enabled === false) continue;
      if (this._inside(s, x, z, -0.05)) f = s.y1;
    }
    return f;
  }

  _inside(s, x, z, m) {
    if (s.r !== undefined) return Math.hypot(x - s.x, z - s.z) < s.r + m;
    const cs = Math.cos(-(s.ry || 0)), sn = Math.sin(-(s.ry || 0));
    const lx = (x - s.x) * cs - (z - s.z) * sn;
    const lz = (x - s.x) * sn + (z - s.z) * cs;
    return Math.abs(lx) < s.hw + m && Math.abs(lz) < s.hd + m;
  }

  /** gather the solids (world colliders with their heights, the caps) */
  refreshSolids() {
    const w = this.world;
    const list = [];
    for (const c of w.colliders) {
      if (c.kind === 'hero' && c.hero === 'bee') continue; // her own soft collider (the controls')
      let e = this.cache.get(c);
      if (!e) {
        e = { c, r: c.r, hw: c.hw, hd: c.hd, ry: c.ry, x: c.x, z: c.z, y0: -Infinity, y1: Infinity, live: false, kind: c.kind || null };
        const g = w.heightAt(c.x, c.z);
        if (Number.isFinite(c.top)) e.y1 = c.top;
        else if (Number.isFinite(c.y1)) e.y1 = c.y1;
        else if (Number.isFinite(c.h)) e.y1 = g + c.h;
        else if (c.kind === 'hero' || (c.r !== undefined && c.r <= SMALL_R)) e.live = true;
        else {
          // as tall as the highest surface over its middle (a stem under its cap, a log, a deck), else low
          let top = -Infinity;
          const probe = (px, pz) => {
            const h = w.standHeight(px, pz, Infinity);
            if (h > top) top = h;
          };
          probe(c.x, c.z);
          if (c.hw !== undefined) {
            const cs = Math.cos(c.ry || 0), sn = Math.sin(c.ry || 0);
            for (const [a, b] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) probe(c.x + (a * c.hw * cs - b * c.hd * sn), c.z + (a * c.hw * sn + b * c.hd * cs));
          }
          e.y1 = top > g + 0.3 ? top : g + LOW_TOP;
        }
        if (Number.isFinite(c.bottom)) e.y0 = c.bottom;
        else if (Number.isFinite(c.y0)) e.y0 = c.y0;
        this.cache.set(c, e);
      }
      list.push(e);
    }
    for (const cap of this.caps()) list.push(cap);
    this.solids = list;
  }

  /** cap volumes: the buildings module's (caps / capVolumes / anchors.caps), normalised once */
  caps() {
    if (this._caps) return this._caps;
    const B = this.ctx.modules?.buildings;
    const pick = (v) => (typeof v === 'function' ? v() : v);
    const src = pick(B?.solids) || pick(B?.capVolumes) || B?.caps || B?.anchors?.solids || B?.anchors?.caps || this.o.caps || [];
    const out = [];
    for (const k of Array.isArray(src) ? src : []) {
      if (!k || !Number.isFinite(k.x) || !Number.isFinite(k.z)) continue;
      const y1 = k.top ?? k.y1 ?? (Number.isFinite(k.y) && Number.isFinite(k.h) ? k.y + k.h : null);
      if (!Number.isFinite(y1)) continue;
      const box = Number.isFinite(k.hw) && Number.isFinite(k.hd);
      const r = k.r ?? k.radius ?? k.cap;
      if (!box && !Number.isFinite(r)) continue;
      const y0 = k.bottom ?? k.y0 ?? y1 - (k.thick ?? k.h ?? (r || 1) * 0.45);
      const e = { x: k.x, z: k.z, y0, y1, kind: k.kind || 'cap', id: k.id || k.house || null, cap: (k.kind || 'cap') === 'cap' };
      if (box) Object.assign(e, { hw: k.hw, hd: k.hd, ry: k.ry || 0 });
      else e.r = r;
      out.push(e);
    }
    this._caps = out;
    return out;
  }

  /** move a body at height y from (x, z) towards (nx, nz) against the solids; fills and returns this._o */
  collide(x, z, nx, nz, y, skip = null) {
    const o = this._o;
    let px = nx, pz = nz;
    o.hit = null;
    const R = FLY.radius, H = FLY.half;
    const w = this.world;
    for (let it = 0; it < 2; it++) {
      for (const s of this.solids) {
        if (s.c && s.c.enabled === false) continue;
        if (skip && skip.includes(s)) continue;
        let y0 = s.y0, y1 = s.y1;
        if (s.live) {
          // a small mover (a hero's soft collider): ground level, about as tall as a mouse
          const g = w.heightAt(s.c.x, s.c.z);
          y0 = g - 0.5;
          y1 = g + 1.45;
        }
        if (y - H >= y1 || y + H <= y0) continue;
        const sx = s.c ? s.c.x : s.x, sz = s.c ? s.c.z : s.z;
        if (s.r !== undefined) {
          const dx = px - sx, dz = pz - sz;
          const d = Math.hypot(dx, dz);
          const min = s.r + R;
          if (d < min) {
            // never be shoved by a small thing she starts inside (her own soft collider)
            if (s.live && Math.hypot(x - sx, z - sz) < min) continue;
            const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0;
            px = sx + ux * min;
            pz = sz + uz * min;
            o.hit = s;
            o.nx = ux;
            o.nz = uz;
          }
        } else {
          const ry = s.c ? s.c.ry || 0 : s.ry || 0;
          const cs = Math.cos(-ry), sn = Math.sin(-ry);
          const lx = (px - sx) * cs - (pz - sz) * sn;
          const lz = (px - sx) * sn + (pz - sz) * cs;
          const qx = clamp(lx, -s.hw, s.hw), qz = clamp(lz, -s.hd, s.hd);
          const dx = lx - qx, dz = lz - qz;
          const d = Math.hypot(dx, dz);
          if (d < R) {
            let ox, oz, nlx, nlz;
            if (d > 1e-6) {
              nlx = dx / d;
              nlz = dz / d;
              ox = qx + nlx * R;
              oz = qz + nlz * R;
            } else {
              const ex = s.hw - Math.abs(lx), ez = s.hd - Math.abs(lz);
              nlx = ex < ez ? Math.sign(lx || 1) : 0;
              nlz = ex < ez ? 0 : Math.sign(lz || 1);
              ox = ex < ez ? Math.sign(lx || 1) * (s.hw + R) : lx;
              oz = ex < ez ? lz : Math.sign(lz || 1) * (s.hd + R);
            }
            const c2 = Math.cos(ry), s2 = Math.sin(ry);
            px = sx + ox * c2 - oz * s2;
            pz = sz + ox * s2 + oz * c2;
            o.hit = s;
            o.nx = nlx * c2 - nlz * s2;
            o.nz = nlx * s2 + nlz * c2;
          }
        }
      }
    }
    o.x = px;
    o.z = pz;
    return o;
  }

  /** the lowest solid bottom over her (a cap's underside) within reach of the top of her body, or Infinity */
  ceilingAt(x, z, y) {
    let c = Infinity;
    for (const s of this.solids) {
      if (s.live || s.y0 === -Infinity || s.y0 < y - 0.05 || s.y0 >= c) continue;
      if (s.c && s.c.enabled === false) continue;
      if (this._inside(s, x, z, FLY.radius * 0.55)) c = s.y0;
    }
    return c;
  }

  // ---- the wind (world.wind, the sky's, else env's) ----
  windAt(x, y, z) {
    const W = this.world.wind;
    const out = this._wv;
    if (W && typeof W.at === 'function') {
      W.at(x, y, z, out);
      // the gust now, and the gust fronts rolling across the clod (the sky's), so she wobbles as one passes her
      const front = typeof W.front === 'function' ? W.front(x, z) : 0;
      this.gust = Math.min(1, (W.gust ?? 0) + 0.6 * front * Math.min(1, (W.base ?? 0.3) * 1.5));
    } else {
      const env = this.ctx.env;
      const k = env?.windStrength ?? 0.3;
      out.x = (env?.wind?.x ?? 0) * k;
      out.z = (env?.wind?.y ?? 0) * k;
      // a slow swell for gusts, from the clock
      const t = this.world.time;
      this.gust = Math.max(0, Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1.3)) * Math.min(1, k * 2);
    }
    return out;
  }

  // ---- placing ----

  /** flying at cruise height over (x, z) */
  place(x, z, yaw) {
    const m = this.m;
    this.refreshSolids();
    this.mode = 'fly';
    this.land = this.lift = this.auto = null;
    this.perch = null;
    m.pos.set(x, 0, z);
    m.vel.set(0, 0, 0);
    m.speed = 0;
    m.facing = yaw ?? m.facing;
    m.faceGoal = null;
    m.air = null;
    this.vy = 0;
    this.groundY = this.world.heightAt(x, z);
    this.floorY = this.floorAt(x, z, this.groundY + 50);
    // above whatever is there (a cap, the stump's top), at cruise
    this.bodyY = this.floorY + FLY.cruise;
    m.y = m.pos.y = this.bodyY - FLY.bodyY;
  }

  /** standing on a point (a perch: { x, y, z } feet height), landed */
  placeOn(x, y, z, yaw, perch = null) {
    const m = this.m;
    this.refreshSolids();
    this.mode = 'landed';
    this.land = this.lift = this.auto = null;
    this.perch = perch;
    m.pos.set(x, y, z);
    m.vel.set(0, 0, 0);
    m.speed = 0;
    m.facing = yaw ?? m.facing;
    m.faceGoal = null;
    m.air = null;
    this.vy = 0;
    this.bodyY = y + FLY.bodyY;
    this.floorY = y;
    m.y = y;
  }

  // ---- landing and taking off ----

  /** start a landing on (x, y, z) (feet height y), optionally a perch */
  landOn(x, y, z, perch = null) {
    if (this.mode === 'landed') return false;
    this.mode = 'landing';
    this.auto = null;
    this.climbing = false;
    const bodyGoal = y + FLY.bodyY;
    // hover over the spot, but under a cap's rim if the spot is under one (a flower box on a house's wall)
    const ceil = this.ceilingAt(x, z, bodyGoal);
    const hoverY = Math.max(bodyGoal + 0.12, Math.min(bodyGoal + 0.85, ceil - FLY.half - 0.08));
    // what the spot is on or against (a house's stem by its flower box): no solid stops her on the way in
    const skip = [];
    for (const s of this.solids) {
      if (s.live || s.y0 > hoverY + FLY.half) continue;
      if (this._inside(s, x, z, FLY.radius + 0.25)) skip.push(s);
    }
    this.land = { x, y, z, perch, phase: 'approach', t: 0, fromY: this.bodyY, fx: 0, fz: 0, hoverY, skip };
    this.perch = perch;
    return true;
  }

  takeOff() {
    if (this.mode !== 'landed' && this.mode !== 'landing') return false;
    const wasPerch = this.perch;
    this.mode = 'takeoff';
    this.land = null;
    this.lift = { t: 0, fromY: this.bodyY };
    this.perch = null;
    this.o.onTakeoff?.(wasPerch);
    return true;
  }

  // ---- the step ----

  update(dt) {
    const m = this.m;
    m.frozen = Math.max(0, m.frozen - dt);
    this.bumpT = Math.max(0, this.bumpT - dt);
    this.solidsT -= dt;
    if (this.solidsT <= 0) {
      this.refreshSolids();
      this.solidsT = 1;
    }
    const x = m.pos.x, z = m.pos.z;
    this.groundY = this.world.heightAt(x, z);
    const wv = this.windAt(x, this.bodyY, z);
    // wobble springs (roll and pitch), kicked by bumps and gusts
    const W = this.wob;
    const dg = this.gust - this.gustPrev;
    this.gustPrev = this.gust;
    if (this.mode !== 'landed') {
      W.rv += dg * 14 + (Math.random() - 0.5) * this.gust * 1.6 * dt * 60 * 0.05;
      W.pv += dg * 6;
    }
    W.rv += (-W.r * 70 - W.rv * 5.5) * dt;
    W.r += W.rv * dt;
    W.pv += (-W.p * 60 - W.pv * 6) * dt;
    W.p += W.pv * dt;

    if (this.mode === 'landed') return this._landed(dt);
    if (this.mode === 'landing') return this._landing(dt);
    if (this.mode === 'takeoff') return this._takeoff(dt);
    return this._fly(dt, wv);
  }

  _turnTo(goal, dt, rate = FLY.turnRate) {
    const m = this.m;
    if (goal === null) {
      m.turnVel *= 1 - Math.min(1, dt * 6);
      return;
    }
    const d = wrapAngle(goal - m.facing);
    const step = Math.sign(d) * Math.min(Math.abs(d), rate * dt * (0.3 + 0.7 * Math.min(1, Math.abs(d) * 1.5)));
    m.facing = wrapAngle(m.facing + step);
    m.turnVel += (step / Math.max(dt, 1e-4) - m.turnVel) * (1 - Math.exp(-dt * 8));
    if (m.faceGoal !== null && Math.abs(d) < 0.02) m.faceGoal = null;
  }

  _fly(dt, wv) {
    const m = this.m;
    const L = this.L;
    let ix = m.input.x, iz = m.input.y;
    const il = Math.hypot(ix, iz);
    let inp = m.frozen > 0 ? 0 : Math.min(1, il);
    const max = m.running ? FLY.dash : FLY.speed;
    let tx = inp > 0 ? (ix / il) * inp * max : 0;
    let tz = inp > 0 ? (iz / il) * inp * max : 0;
    let acc = inp > 0 ? FLY.accel : FLY.brake;
    // autopilot (G: flying over to whoever called), only while no one steers her: a velocity that slows as she
    // nears the spot, so she arrives and hovers instead of coasting past
    if (this.auto && !inp) {
      const a = this.auto;
      a.t -= dt;
      const dx = a.x - m.pos.x, dz = a.z - m.pos.z, d = Math.hypot(dx, dz);
      const v = Math.hypot(m.vel.x, m.vel.z);
      if ((d <= a.stop + 0.15 && v < 0.35) || a.t <= 0) {
        if (a.face) m.faceGoal = Math.atan2(a.face.x - m.pos.x, a.face.z - m.pos.z);
        this.auto = null;
      } else {
        const want = Math.min(FLY.speed, 1.1 * Math.max(0, d - a.stop * 0.5));
        tx = d > 1e-4 ? (dx / d) * want : 0;
        tz = d > 1e-4 ? (dz / d) * want : 0;
        acc = 3.4;
        inp = Math.min(1, want / FLY.speed);
      }
    }
    const k = 1 - Math.exp(-acc * dt);
    m.vel.x += (tx - m.vel.x) * k;
    m.vel.z += (tz - m.vel.z) * k;
    if (inp === 0 && Math.hypot(m.vel.x, m.vel.z) < 0.02) m.vel.x = m.vel.z = 0;

    // the rim: a soft push back towards the middle, firmer the further out
    let x = m.pos.x, z = m.pos.z;
    if (L?.edgeDist) {
      const ed = L.edgeDist(x, z);
      if (ed < FLY.rimIn) {
        const cx = (L.CENTRE?.x ?? 0) - x, cz = (L.CENTRE?.z ?? 0) - z;
        const cl = Math.hypot(cx, cz) || 1;
        const ux = cx / cl, uz = cz / cl;
        const push = clamp((FLY.rimIn - ed) / (FLY.rimIn + FLY.rimOut), 0, 1);
        // take away the outward part of her velocity and nudge her in
        const out = -(m.vel.x * ux + m.vel.z * uz);
        if (out > 0) {
          m.vel.x += ux * out * push * Math.min(1, dt * 6);
          m.vel.z += uz * out * push * Math.min(1, dt * 6);
        }
        m.vel.x += ux * push * 7 * dt;
        m.vel.z += uz * push * 7 * dt;
      }
    }

    // the wind's drift: a little, more in a gust; hovering, she works her way back to where she was (a spring on the
    // drift, so a gust sways her about and an idle bee never drifts off across the wood)
    const drift = 0.22 + 0.35 * this.gust;
    const dxw = wv.x * drift * dt - this.drift.x * 0.9 * dt;
    const dzw = wv.z * drift * dt - this.drift.z * 0.9 * dt;
    this.drift.x += dxw;
    this.drift.z += dzw;
    let nx = x + m.vel.x * dt + dxw;
    let nz = z + m.vel.z * dt + dzw;
    const r = this.collide(x, z, nx, nz, this.bodyY);
    if (r.hit) {
      const vn = m.vel.x * r.nx + m.vel.z * r.nz;
      const top = r.hit.live ? this.world.heightAt(r.hit.c.x, r.hit.c.z) + 1.45 : r.hit.y1;
      if (vn < 0 && top - (this.bodyY - FLY.half) < FLY.hop) {
        // a low thing (a cottage's cap, a log, a cone's end): she rises up and over it, sliding along its side
        this.hop = Math.max(this.hop, top + FLY.half + 0.3);
        this.hopT = 0.5;
        m.vel.x -= vn * r.nx * 0.9;
        m.vel.z -= vn * r.nz * 0.9;
      } else if (vn < 0) {
        // into it: a soft bounce, the speed mostly gone, a wobble
        const sp = -vn;
        m.vel.x -= 1.35 * vn * r.nx;
        m.vel.z -= 1.35 * vn * r.nz;
        m.vel.x *= 0.7;
        m.vel.z *= 0.7;
        if (sp > 0.6) {
          const side = Math.sign(Math.sin(m.facing) * r.nz - Math.cos(m.facing) * r.nx) || 1;
          this.wob.rv += side * clamp(sp * 1.6, 1, 6);
          this.wob.pv -= clamp(sp * 1.2, 0.6, 4);
          if (this.bumpT <= 0) {
            this.bumpT = 0.45;
            this.o.onBump?.(r.hit, sp);
          }
        }
      }
    }
    nx = r.x;
    nz = r.z;
    // never far out over the cloud sea (and inside the plan's bounds)
    if (L?.edgeDist && L.edgeDist(nx, nz) < -FLY.rimOut) {
      const cx = (L.CENTRE?.x ?? 0) - nx, cz = (L.CENTRE?.z ?? 0) - nz;
      const cl = Math.hypot(cx, cz) || 1;
      const over = -FLY.rimOut - L.edgeDist(nx, nz);
      nx += (cx / cl) * over;
      nz += (cz / cl) * over;
    }
    const b = this.world.bounds;
    if (b) {
      nx = clamp(nx, b.x0, b.x1);
      nz = clamp(nz, b.z0, b.z1);
    }
    const moved = Math.hypot(nx - x, nz - z);
    m.pos.x = nx;
    m.pos.z = nz;
    const sp = moved / Math.max(dt, 1e-4);
    m.speed += (Math.min(sp, Math.hypot(m.vel.x, m.vel.z) + 0.05) - m.speed) * (1 - Math.exp(-dt * 12));

    // height: cruise over the floor below (and a moment ahead), climb while Space is held
    this.groundY = this.world.heightAt(nx, nz);
    const f0 = this.floorAt(nx, nz, this.bodyY);
    const la = FLY.lookAhead;
    const f1 = this.floorAt(nx + m.vel.x * la, nz + m.vel.z * la, this.bodyY);
    this.floorY = f0;
    const lev = L?.waterLevelAt?.(nx, nz);
    this.overWater = lev !== null && lev !== undefined && lev >= f0 - 0.01;
    const f = Math.max(f0, f1);
    const cruiseY = f + FLY.cruise;
    const ceilY = Math.max(this.groundY + FLY.ceiling, f + FLY.cruise + 1.2);
    this.hopT = Math.max(0, this.hopT - dt);
    if (this.hopT <= 0) this.hop = -Infinity;
    const goal = Math.max(this.climbing ? ceilY : cruiseY, this.hop);
    const err = goal - this.bodyY;
    const want = clamp(err * (this.hopT > 0 ? 3.2 : 2.0), -FLY.sink, this.climbing ? FLY.climb : FLY.rise);
    this.vy += (want - this.vy) * (1 - Math.exp(-dt * 4.5));
    let y = this.bodyY + this.vy * dt;
    // never into the floor
    const minY = f0 + FLY.half + 0.12;
    if (y < minY) {
      y = minY;
      if (this.vy < 0) this.vy = 0;
    }
    // a cap or a ledge over her: she bonks it softly
    const ceil = this.ceilingAt(nx, nz, this.bodyY);
    if (y + FLY.half > ceil - 0.04) {
      y = ceil - 0.04 - FLY.half;
      if (this.vy > 0.7) {
        this.wob.pv += clamp(this.vy * 1.4, 1, 4);
        if (this.bumpT <= 0) {
          this.bumpT = 0.45;
          this.o.onBump?.({ kind: 'ceiling' }, this.vy);
        }
      }
      if (this.vy > 0) this.vy = 0;
    }
    this.bodyY = y;
    m.y = m.pos.y = y - FLY.bodyY;

    // facing: into the flight when moving, else what she was asked to face
    let goalYaw = null;
    const hv = Math.hypot(m.vel.x, m.vel.z);
    if (hv > 0.35 && (inp > 0 || hv > 1.2)) goalYaw = Math.atan2(m.vel.x, m.vel.z);
    else if (m.faceGoal !== null) goalYaw = m.faceGoal;
    this._turnTo(goalYaw, dt);

    // bank into turns, lean with speed and climb
    const bankGoal = clamp(-m.turnVel * (0.25 + hv * 0.07), -0.7, 0.7);
    this.bank += (bankGoal - this.bank) * (1 - Math.exp(-dt * 6));
    const tiltGoal = 0.12 * clamp(hv / FLY.speed, 0, 1.4) - 0.12 * clamp(this.vy / FLY.climb, -1, 1);
    this.tilt += (tiltGoal - this.tilt) * (1 - Math.exp(-dt * 5));
  }

  _landing(dt) {
    const m = this.m;
    const a = this.land;
    a.t += dt;
    const bodyGoal = a.y + FLY.bodyY;
    if (a.phase === 'approach') {
      // fly to a point a little over the landing spot (solids still count, but for what the spot is on), then settle
      // straight down
      const hoverY = a.hoverY;
      const dx = a.x - m.pos.x, dz = a.z - m.pos.z, d = Math.hypot(dx, dz);
      const vmax = clamp(d * 1.8, 0.6, 4.2);
      const tx = d > 1e-4 ? (dx / d) * vmax : 0, tz = d > 1e-4 ? (dz / d) * vmax : 0;
      const k = 1 - Math.exp(-4 * dt);
      m.vel.x += (tx - m.vel.x) * k;
      m.vel.z += (tz - m.vel.z) * k;
      // descend no lower than a little over the floor until she is over the spot
      const fl = this.floorAt(m.pos.x, m.pos.z, this.bodyY);
      const goalY = Math.max(hoverY, d > 1.2 ? fl + FLY.half + 0.5 : hoverY);
      const want = clamp((goalY - this.bodyY) * 2.2, -2.6, 3.2);
      this.vy += (want - this.vy) * (1 - Math.exp(-dt * 5));
      const r = this.collide(m.pos.x, m.pos.z, m.pos.x + m.vel.x * dt, m.pos.z + m.vel.z * dt, this.bodyY, a.skip);
      m.pos.x = r.x;
      m.pos.z = r.z;
      this.bodyY += this.vy * dt;
      const ceil = this.ceilingAt(m.pos.x, m.pos.z, this.bodyY);
      if (this.bodyY + FLY.half > ceil - 0.04) {
        this.bodyY = ceil - 0.04 - FLY.half;
        if (this.vy > 0) this.vy = 0;
      }
      const yaw = d > 0.5 ? Math.atan2(dx, dz) : m.faceGoal;
      this._turnTo(yaw, dt, 5);
      m.speed = Math.hypot(m.vel.x, m.vel.z);
      if ((d < 0.3 && Math.abs(this.bodyY - hoverY) < 0.35) || (a.t > 1.2 && d < 0.6) || (a.t > 2.4 && d < 2.2)) {
        a.phase = 'settle';
        a.t = 0;
        a.fromY = this.bodyY;
        a.fx = m.pos.x;
        a.fz = m.pos.z;
      } else if (a.t > 6) {
        // could not get there: give up, wobble
        this.mode = 'fly';
        this.land = null;
        this.perch = null;
        this.wob.rv += 2.5;
      }
    } else {
      // settle: down onto the spot over 0.7 s, the legs reaching for it
      const T = 0.7;
      const u = clamp(a.t / T, 0, 1);
      const e = u * u * (3 - 2 * u);
      m.pos.x = a.fx + (a.x - a.fx) * e;
      m.pos.z = a.fz + (a.z - a.fz) * e;
      this.bodyY = a.fromY + (bodyGoal - a.fromY) * (1 - (1 - u) * (1 - u));
      this.vy = 0;
      m.vel.set(0, 0, 0);
      m.speed = 0;
      this._turnTo(m.faceGoal, dt, 4);
      if (u >= 1) {
        this.mode = 'landed';
        this.land = null;
        this.bodyY = bodyGoal;
        this.floorY = a.y;
        this.o.onLand?.(a.perch, a.x, a.y, a.z);
      }
    }
    this.bank *= 1 - Math.min(1, dt * 5);
    this.tilt += (-0.05 - this.tilt) * (1 - Math.exp(-dt * 4));
    m.y = m.pos.y = this.bodyY - FLY.bodyY;
  }

  _takeoff(dt) {
    const m = this.m;
    const a = this.lift;
    a.t += dt;
    const T = 0.55;
    const u = clamp(a.t / T, 0, 1);
    this.bodyY = a.fromY + 0.95 * (1 - (1 - u) * (1 - u));
    this.vy = 1.6 * (1 - u);
    m.vel.x *= 1 - Math.min(1, dt * 4);
    m.vel.z *= 1 - Math.min(1, dt * 4);
    m.speed = 0;
    m.y = m.pos.y = this.bodyY - FLY.bodyY;
    if (u >= 1) {
      this.mode = 'fly';
      this.lift = null;
    }
  }

  _landed(dt) {
    const m = this.m;
    // a step or two: walk slowly where WASD says, within the perch (or on the ground / surface)
    const il = Math.hypot(m.input.x, m.input.y);
    const inp = m.frozen > 0 ? 0 : Math.min(1, il);
    const tx = inp > 0 ? (m.input.x / il) * inp * FLY.walk : 0;
    const tz = inp > 0 ? (m.input.y / il) * inp * FLY.walk : 0;
    const k = 1 - Math.exp(-8 * dt);
    m.vel.x += (tx - m.vel.x) * k;
    m.vel.z += (tz - m.vel.z) * k;
    let nx = m.pos.x + m.vel.x * dt, nz = m.pos.z + m.vel.z * dt;
    const p = this.perch;
    let y = m.pos.y;
    if (p && p.x !== undefined) {
      // keep to the perch's top (its radius, less a little)
      const pr = Math.max(0.05, (p.r ?? 0.5) - 0.15);
      const dx = nx - p.x, dz = nz - p.z, d = Math.hypot(dx, dz);
      if (d > pr) {
        nx = p.x + (dx / d) * pr;
        nz = p.z + (dz / d) * pr;
      }
      y = p.y;
    } else {
      // on the ground or a surface: the world's rules (no deep water, colliders), never shoved by a collider she
      // stands in (her own soft one, as the kit's mover)
      const w = this.world;
      let off = null;
      if (nx !== m.pos.x || nz !== m.pos.z) {
        for (const c of w.colliders) if (c.enabled !== false && this._inside(c, m.pos.x, m.pos.z, -0.01)) (off ||= []).push(c);
        if (off) for (const c of off) c.enabled = false;
      }
      let r;
      try {
        r = w.move(m.pos.x, m.pos.z, nx, nz, 0.3, this._o);
      } finally {
        if (off) for (const c of off) c.enabled = true;
      }
      const h = this.world.standHeight(r.x, r.z, m.pos.y + 0.3);
      const lev = this.L?.waterLevelAt?.(r.x, r.z);
      if (Math.abs(h - m.pos.y) < 0.35 && !(lev !== null && lev !== undefined && lev > h + 0.02)) {
        nx = r.x;
        nz = r.z;
        y = h;
      } else {
        nx = m.pos.x;
        nz = m.pos.z;
      }
    }
    const moved = Math.hypot(nx - m.pos.x, nz - m.pos.z);
    this.walked += moved;
    m.pos.x = nx;
    m.pos.z = nz;
    m.y = m.pos.y = y;
    this.bodyY = y + FLY.bodyY;
    this.floorY = y;
    m.speed = moved / Math.max(dt, 1e-4);
    const goal = inp > 0 && Math.hypot(m.vel.x, m.vel.z) > 0.1 ? Math.atan2(m.vel.x, m.vel.z) : m.faceGoal;
    this._turnTo(goal, dt, 5);
    this.bank *= 1 - Math.min(1, dt * 6);
    this.tilt *= 1 - Math.min(1, dt * 6);
  }
}

export { sstep };
