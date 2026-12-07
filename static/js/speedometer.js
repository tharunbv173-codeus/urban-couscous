/**
 * MODULE 3: REAL-TIME HUD SPEEDOMETER
 * High-performance HTML5 Canvas gauge with dynamic color zones,
 * animated needle damping, digital readout, and unit conversion.
 */

class Speedometer {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');

    this.currentSpeed = 0;
    this.targetSpeed = 0;
    this.maxSpeed = 140; // Max dial speed
    this.unit = 'kmh'; // 'kmh' or 'mph'
    
    // Geometry angles in radians (dial spans from 135 deg to 405 deg / -225 to 45 deg)
    this.startAngle = Math.PI * 0.75;
    this.endAngle = Math.PI * 2.25;

    this.digitalSpeedEl = document.getElementById('digital-speed-val');
    this.digitalUnitEl = document.getElementById('digital-speed-unit');
    this.statusBadgeEl = document.getElementById('speed-status-badge');
    this.speedLimitSignEl = document.getElementById('speed-limit-val');

    this.bindUnitToggles();
    this.startRenderLoop();
  }

  bindUnitToggles() {
    const btnKmh = document.getElementById('unit-kmh');
    const btnMph = document.getElementById('unit-mph');

    if (btnKmh && btnMph) {
      btnKmh.addEventListener('click', () => {
        this.unit = 'kmh';
        btnKmh.classList.add('active');
        btnMph.classList.remove('active');
        if (this.digitalUnitEl) this.digitalUnitEl.textContent = 'KM/H';
      });

      btnMph.addEventListener('click', () => {
        this.unit = 'mph';
        btnMph.classList.add('active');
        btnKmh.classList.remove('active');
        if (this.digitalUnitEl) this.digitalUnitEl.textContent = 'MPH';
      });
    }
  }

  setSpeed(speedKmh, speedLimit = 70, isDriving = true) {
    this.targetSpeed = Math.max(0, Math.min(speedKmh, this.maxSpeed));
    this.isDriving = isDriving;
    if (this.speedLimitSignEl) {
      const displayLimit = this.unit === 'mph' ? Math.round(speedLimit * 0.621371) : Math.round(speedLimit);
      this.speedLimitSignEl.textContent = displayLimit;
    }
  }

  startRenderLoop() {
    const render = () => {
      // Smooth needle interpolation (spring-damper)
      this.currentSpeed += (this.targetSpeed - this.currentSpeed) * 0.15;
      this.draw();
      this.updateDigitalDisplays();
      requestAnimationFrame(render);
    };
    requestAnimationFrame(render);
  }

  updateDigitalDisplays() {
    let displaySpeed = this.currentSpeed;
    if (this.unit === 'mph') {
      displaySpeed = this.currentSpeed * 0.621371;
    }
    const rounded = Math.round(displaySpeed);

    if (this.digitalSpeedEl) {
      this.digitalSpeedEl.textContent = rounded;
    }

    // Update status badge
    if (this.statusBadgeEl) {
      if (!this.isDriving && this.currentSpeed < 2) {
        this.statusBadgeEl.textContent = 'READY / PARKED';
        this.statusBadgeEl.className = 'speed-condition-badge status-freeflow';
      } else if (this.currentSpeed < 12) {
        this.statusBadgeEl.textContent = 'GRIDLOCK / JAM';
        this.statusBadgeEl.className = 'speed-condition-badge status-congested';
      } else if (this.currentSpeed < 25) {
        this.statusBadgeEl.textContent = 'HEAVY CONGESTION';
        this.statusBadgeEl.className = 'speed-condition-badge status-congested';
      } else if (this.currentSpeed < 45) {
        this.statusBadgeEl.textContent = 'MODERATE SLOWDOWN';
        this.statusBadgeEl.className = 'speed-condition-badge status-slow';
      } else {
        this.statusBadgeEl.textContent = 'FREE FLOW';
        this.statusBadgeEl.className = 'speed-condition-badge status-freeflow';
      }
    }
  }

  draw() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w / 2;
    const cy = h * 0.62;
    const radius = Math.min(w, h) * 0.44;

    this.ctx.clearRect(0, 0, w, h);

    // 1. Draw outer background arc track
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, radius, this.startAngle, this.endAngle);
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    this.ctx.lineWidth = 14;
    this.ctx.lineCap = 'round';
    this.ctx.stroke();

    // 2. Draw Speed Gradient Zones
    // Red (0-20 km/h) -> Yellow (20-45 km/h) -> Green (45-120 km/h) -> Cyan/Purple (120-140 km/h)
    const arcSpan = this.endAngle - this.startAngle;

    const zones = [
      { start: 0, end: 20, color: '#ef4444' },    // Gridlock / Heavy
      { start: 20, end: 45, color: '#f59e0b' },   // Slow / Moderate
      { start: 45, end: 110, color: '#10b981' },  // Free Flow
      { start: 110, end: 140, color: '#06b6d4' }  // High Speed
    ];

    zones.forEach(z => {
      const a1 = this.startAngle + (z.start / this.maxSpeed) * arcSpan;
      const a2 = this.startAngle + (z.end / this.maxSpeed) * arcSpan;

      this.ctx.beginPath();
      this.ctx.arc(cx, cy, radius, a1, a2);
      this.ctx.strokeStyle = z.color;
      this.ctx.lineWidth = 10;
      this.ctx.stroke();
    });

    // 3. Draw Active Speed Progress Glow
    const currentAngle = this.startAngle + (this.currentSpeed / this.maxSpeed) * arcSpan;
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, radius, this.startAngle, currentAngle);
    this.ctx.strokeStyle = '#38bdf8';
    this.ctx.lineWidth = 12;
    this.ctx.shadowColor = '#06b6d4';
    this.ctx.shadowBlur = 12;
    this.ctx.stroke();
    this.ctx.shadowBlur = 0; // reset shadow

    // 4. Draw Dial Ticks & Numbers
    const step = 20;
    for (let s = 0; s <= this.maxSpeed; s += step) {
      const angle = this.startAngle + (s / this.maxSpeed) * arcSpan;
      const isMajor = s % 40 === 0;

      const innerR = radius - (isMajor ? 16 : 10);
      const outerR = radius - 2;

      const x1 = cx + Math.cos(angle) * innerR;
      const y1 = cy + Math.sin(angle) * innerR;
      const x2 = cx + Math.cos(angle) * outerR;
      const y2 = cy + Math.sin(angle) * outerR;

      this.ctx.beginPath();
      this.ctx.moveTo(x1, y1);
      this.ctx.lineTo(x2, y2);
      this.ctx.strokeStyle = isMajor ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.25)';
      this.ctx.lineWidth = isMajor ? 2 : 1;
      this.ctx.stroke();

      // Tick Text
      if (isMajor) {
        const textR = radius - 26;
        const tx = cx + Math.cos(angle) * textR;
        const ty = cy + Math.sin(angle) * textR;

        this.ctx.font = '600 10px Chakra Petch, sans-serif';
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText(s.toString(), tx, ty);
      }
    }

    // 5. Draw Animated Needle
    const needleR = radius - 8;
    const nx = cx + Math.cos(currentAngle) * needleR;
    const ny = cy + Math.sin(currentAngle) * needleR;

    this.ctx.beginPath();
    this.ctx.moveTo(cx, cy);
    this.ctx.lineTo(nx, ny);
    this.ctx.strokeStyle = '#f43f5e';
    this.ctx.lineWidth = 3;
    this.ctx.shadowColor = '#f43f5e';
    this.ctx.shadowBlur = 8;
    this.ctx.stroke();
    this.ctx.shadowBlur = 0;

    // 6. Draw Center Hub
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    this.ctx.fillStyle = '#38bdf8';
    this.ctx.fill();

    this.ctx.beginPath();
    this.ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    this.ctx.fillStyle = '#0f172a';
    this.ctx.fill();
  }
}
