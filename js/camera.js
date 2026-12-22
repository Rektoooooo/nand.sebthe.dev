// One camera for eight orders of magnitude.
//
// Distances are in wiring tracks (2.5 micrometres). The camera looks at a point (x, y) on the
// chip; h is how much of the world fits in the height of the window. Everything handed to the
// GPU is relative to that point and divided by h, so numbers stay small at every scale.
(function (root) {
  const NN = (root.NN = root.NN || {});
  const FOV = (28 * Math.PI) / 180, TAN = Math.tan(FOV / 2), D = 0.5 / TAN;

  class Camera {
    constructor() {
      this.x = 0; this.y = 0; this.h = 1; this.pitch = 0; this.yaw = 0;
      this.w = 1; this.hpx = 1;
      this.m = new Float32Array(16);
      this.r = new Float32Array(9);
      this.shiftX = 0; this.shiftY = 0;    // moves the picture aside for panels, in half-windows
    }
    size(w, h) { this.w = w; this.hpx = h; }
    get ppu() { return this.hpx / this.h; }
    /** Like h, but fair to tall and narrow windows. */
    get e() { return Math.min(this.h, (this.h * this.w) / this.hpx / 1.29); }

    update() {
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      // rows of the rotation: world (x right, y up, z towards us) to view
      const r = this.r;
      r[0] = cy; r[1] = sy; r[2] = 0;
      r[3] = -sy * cp; r[4] = cy * cp; r[5] = sp;
      r[6] = sy * sp; r[7] = -cy * sp; r[8] = cp;
      const asp = this.w / this.hpx, n = 0.08, f = 60, fx = 1 / (TAN * asp), fy = 1 / TAN;
      const a = (n + f) / (n - f), b = (2 * n * f) / (n - f);
      const m = this.m;
      for (let c = 0; c < 3; c++) {
        const zx = r[c], zy = r[3 + c], zz = r[6 + c];
        m[c * 4] = fx * zx - this.shiftX * zz;
        m[c * 4 + 1] = fy * zy - this.shiftY * zz;
        m[c * 4 + 2] = a * zz;
        m[c * 4 + 3] = -zz;
      }
      m[12] = this.shiftX * D; m[13] = this.shiftY * D; m[14] = -a * D + b; m[15] = D;
      return this;
    }

    /** Chip position (x, y down, z up) to window pixels. Returns null behind the camera. */
    project(x, y, z) {
      const X = (x - this.x) / this.h, Y = -(y - this.y) / this.h, Z = (z || 0) / this.h, m = this.m;
      const w = m[3] * X + m[7] * Y + m[11] * Z + m[15];
      if (w < 0.05) return null;
      return [((m[0] * X + m[4] * Y + m[8] * Z + m[12]) / w * 0.5 + 0.5) * this.w, (0.5 - (m[1] * X + m[5] * Y + m[9] * Z + m[13]) / w * 0.5) * this.hpx, w];
    }

    /** Camera position and the direction through a window point, in chip axes with y up, divided by h. */
    ray(px, py) {
      const r = this.r, asp = this.w / this.hpx;
      const vx = ((px / this.w) * 2 - 1 - this.shiftX) * TAN * asp, vy = (1 - (py / this.hpx) * 2 - this.shiftY) * TAN;
      const back = (x, y, z) => [r[0] * x + r[3] * y + r[6] * z, r[1] * x + r[4] * y + r[7] * z, r[2] * x + r[5] * y + r[8] * z];
      return { o: back(0, 0, D), d: back(vx, vy, -1) };
    }

    /** The point of the plane z (in tracks) under a window pixel. */
    pick(px, py, z) {
      const { o, d } = this.ray(px, py), Z = (z || 0) / this.h, t = (Z - o[2]) / d[2];
      if (!(t > 0)) return null;
      return [this.x + (o[0] + d[0] * t) * this.h, this.y - (o[1] + d[1] * t) * this.h];
    }
  }
  Camera.TAN = TAN; Camera.D = D;
  NN.Camera = Camera;
})(typeof window !== "undefined" ? window : globalThis);
