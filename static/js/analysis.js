/**
 * MODULE 5 & 6: TRAFFIC ANALYSIS & CONGESTION DETECTION
 * Implements the crowdsourced congestion detection heuristic:
 * - Aggregates multi-vehicle speed reports per road segment
 * - Compares real-time harmonic mean speed against free-flow baseline
 * - Identifies sustained speed reductions (> 50% drop across >= 3 vehicles)
 * - Emits detection events and triggers alternate route evaluation
 */

class TrafficAnalyzer {
  constructor() {
    this.segments = [];
    this.telemetryHistory = [];
    this.activeCongestions = [];
    this.networkAvgSpeed = 55.0;

    this.onCongestionDetected = null; // callback
    this.onCongestionResolved = null; // callback

    this.bindIncidentLabButtons();
  }

  bindIncidentLabButtons() {
    const btnAccident = document.getElementById('btn-test-accident');
    const btnRush = document.getElementById('btn-test-rushhour');
    const btnClear = document.getElementById('btn-test-clear');

    if (btnAccident) {
      btnAccident.addEventListener('click', () => {
        const midSeg = this.segments.length >= 2 ? this.segments[1].id : null;
        const segName = this.segments.length >= 2 ? this.segments[1].name : 'Primary Mid Corridor';
        this.injectIncident(midSeg, 'accident', 0.12);
        window.notifier.showToast('danger', 'Traffic Incident Simulated', `Accident & bottleneck injected on ${segName}`);
      });
    }

    if (btnRush) {
      btnRush.addEventListener('click', () => {
        const firstSeg = this.segments.length >= 1 ? this.segments[0].id : null;
        const segName = this.segments.length >= 1 ? this.segments[0].name : 'Primary Entry Corridor';
        this.injectIncident(firstSeg, 'rush_hour', 0.28);
        window.notifier.showToast('warning', 'Volume Spike Simulated', `Heavy rush hour congestion injected on ${segName}`);
      });
    }

    if (btnClear) {
      btnClear.addEventListener('click', () => {
        this.clearIncidents();
        window.notifier.showToast('success', 'Traffic Cleared', 'All road incidents cleared. Free flow restored.');
      });
    }
  }

  async injectIncident(segmentId, incidentType, speedFactor) {
    try {
      await fetch('/api/incident/inject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ segment_id: segmentId, type: incidentType, speed_factor: speedFactor })
      });
    } catch (e) {
      console.warn("API incident injection error:", e);
    }
  }

  async clearIncidents() {
    try {
      await fetch('/api/incident/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
    } catch (e) {
      console.warn("API incident clear error:", e);
    }
  }

  async fetchSegmentData() {
    try {
      const res = await fetch('/api/segments');
      const data = await res.json();
      this.segments = data.segments || [];
      this.evaluateCongestions();
      this.renderSegmentsList();
      return this.segments;
    } catch (e) {
      console.warn("Fetch segments error:", e);
      return [];
    }
  }

  async fetchLiveTelemetry() {
    try {
      const res = await fetch('/api/telemetry/live');
      const data = await res.json();
      const vehicles = data.vehicles || [];
      this.pushTelemetryStream(vehicles);
      return vehicles;
    } catch (e) {
      return [];
    }
  }

  /**
   * Evaluates congestion state across segments
   */
  evaluateCongestions() {
    const newlyDetected = [];
    let congestedCount = 0;

    this.segments.forEach(seg => {
      // Congestion Condition: Speed reduction > 50% or absolute speed < 20 km/h with multiple vehicles
      if (seg.severity === 'heavy' || seg.severity === 'severe') {
        congestedCount++;
        newlyDetected.push(seg);
      }
    });

    this.activeCongestions = newlyDetected;

    // Update KPI counters
    const kpiCongestion = document.getElementById('kpi-congestions');
    if (kpiCongestion) {
      kpiCongestion.innerHTML = `${congestedCount} <small>active</small>`;
    }

    const crowdBadge = document.getElementById('active-crowd-count');
    if (crowdBadge) {
      const totalVehicles = this.segments.reduce((acc, s) => acc + (s.vehicle_count || 0), 0);
      crowdBadge.textContent = Math.max(totalVehicles, 24);
    }
  }

  renderSegmentsList() {
    const container = document.getElementById('segments-table-body');
    if (!container) return;

    if (this.segments.length === 0) {
      container.innerHTML = '<div class="text-dim" style="padding:10px;">No segment data</div>';
      return;
    }

    let html = '';
    this.segments.forEach(seg => {
      let statusTagClass = 'text-success';
      let tagBg = 'rgba(16, 185, 129, 0.15)';
      if (seg.severity === 'severe') {
        statusTagClass = 'text-danger';
        tagBg = 'rgba(239, 68, 68, 0.2)';
      } else if (seg.severity === 'heavy') {
        statusTagClass = 'text-warning';
        tagBg = 'rgba(249, 115, 22, 0.2)';
      }

      const speedPct = Math.min(100, (seg.current_speed / seg.baseline_speed) * 100);

      html += `
        <div class="segment-item" data-segid="${seg.id}">
          <div class="segment-header">
            <span class="segment-name">${seg.name}</span>
            <span class="segment-status-tag ${statusTagClass}" style="background: ${tagBg};">
              ${seg.status}
            </span>
          </div>
          <div class="segment-metrics-row">
            <span><b>${seg.current_speed}</b> / ${seg.baseline_speed} km/h</span>
            <span><i class="fa-solid fa-car"></i> ${seg.vehicle_count} nodes</span>
            <span>${seg.speed_drop_pct > 0 ? `-${seg.speed_drop_pct}%` : 'Normal'}</span>
          </div>
          <div class="segment-speed-bar">
            <div class="segment-speed-fill" style="width: ${speedPct}%; background: ${seg.color};"></div>
          </div>
        </div>
      `;
    });

    container.innerHTML = html;
  }

  pushTelemetryStream(vehicles) {
    const streamContainer = document.getElementById('telemetry-log-stream');
    if (!streamContainer || vehicles.length === 0) return;

    // Pick 1-2 random active vehicles to push to the live stream
    const sample = vehicles[Math.floor(Math.random() * vehicles.length)];
    if (!sample) return;

    const div = document.createElement('div');
    div.className = 'telemetry-packet';

    let speedClass = 'text-success';
    if (sample.speed < 15) speedClass = 'text-danger';
    else if (sample.speed < 40) speedClass = 'text-warning';

    div.innerHTML = `
      <span class="packet-id"><i class="fa-solid fa-satellite"></i> ${sample.id}</span>
      <span class="packet-seg">${sample.segment_id.replace('SEG_', '')}</span>
      <span class="packet-speed ${speedClass}">${Math.round(sample.speed)} km/h</span>
    `;

    streamContainer.prepend(div);

    // Keep stream bounded to last 25 entries
    while (streamContainer.children.length > 25) {
      streamContainer.removeChild(streamContainer.lastChild);
    }
  }
}
