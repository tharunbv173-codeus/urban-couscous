/**
 * DESTINATION SEARCH, LIVE GPS ORIGIN & VEHICLE TYPE ROUTER
 * - Autocomplete destination search (Photon + Nominatim + offline quick presets)
 * - Click-on-map destination pinning
 * - Real-road primary + alternative routing via OSRM
 * - Vehicle-type-aware speed limits, icons, ETAs & Google Maps handoff link
 */

const PRESET_DESTINATIONS = [
  { name: 'Chitradurga Fort', sub: 'Fort Area, Chitradurga', lat: 14.21305, lng: 76.39489 },
  { name: 'Murugha Matha, Chitradurga', sub: 'NH-48, Chitradurga', lat: 14.21432, lng: 76.39537 },
  { name: 'NH-48 Challakere Bypass Junction', sub: 'Chitradurga, Karnataka', lat: 14.24213, lng: 76.41603 },
  { name: 'Davanagere City Center', sub: 'NH-48 North, Karnataka', lat: 14.4644, lng: 75.9218 },
  { name: 'Tumakuru City', sub: 'NH-48 South, Karnataka', lat: 13.3379, lng: 77.1173 },
  { name: 'Bengaluru (MG Road)', sub: 'Bengaluru, Karnataka', lat: 12.9716, lng: 77.5946 }
];

class DestinationSearchManager {
  constructor(gpsTracker, mapManager, routeRecommender, trafficAnalyzer) {
    this.gpsTracker = gpsTracker;
    this.mapManager = mapManager;
    this.routeRecommender = routeRecommender;
    this.trafficAnalyzer = trafficAnalyzer;

    this.inputEl = document.getElementById('destination-search-input');
    this.dropdownEl = document.getElementById('search-suggestions');
    this.btnClear = document.getElementById('btn-clear-destination');
    this.btnGo = document.getElementById('btn-search-destination');
    this.btnPickMap = document.getElementById('btn-pick-on-map');
    this.btnGpsOrigin = document.getElementById('btn-use-gps-origin');
    this.btnOpenGmaps = document.getElementById('btn-open-gmaps-external');
    this.destPill = document.getElementById('destination-status-pill');
    this.destPillText = document.getElementById('destination-pill-text');

    this.currentDestination = null;
    this.searchTimer = null;
    this.lastResults = [];
    this.selectedIdx = -1;

    this.bindEvents();
  }

  bindEvents() {
    // Vehicle Type Chips
    const chips = document.querySelectorAll('#vehicle-type-selector .vehicle-chip');
    chips.forEach(chip => {
      chip.addEventListener('click', () => {
        chips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const vType = chip.getAttribute('data-vehicle') || 'car';
        this.handleVehicleTypeChange(vType);
      });
    });

    // Live GPS Origin snap button
    if (this.btnGpsOrigin) {
      this.btnGpsOrigin.addEventListener('click', () => {
        this.gpsTracker.enableRealGPS((lat, lng) => {
          this.mapManager.followVehicle = true;
          const btnCenter = document.getElementById('btn-center-vehicle');
          if (btnCenter) btnCenter.classList.add('active');
          this.mapManager.centerOnCoords(lat, lng, 14);
          if (this.currentDestination) {
            this.routeToDestination(this.currentDestination);
          } else {
            fetch('/api/simulation/relocate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ lat, lng })
            }).then(() => this.refreshAllMapData()).catch(() => {});
          }
        });
      });
    }

    // Search input typing & keyboard navigation
    if (this.inputEl) {
      this.inputEl.addEventListener('focus', () => {
        if (!this.inputEl.value.trim()) {
          this.renderSuggestions(PRESET_DESTINATIONS);
        } else if (this.lastResults.length > 0) {
          this.dropdownEl.classList.remove('hidden');
        }
      });

      this.inputEl.addEventListener('input', () => {
        const q = this.inputEl.value.trim();
        if (this.btnClear) this.btnClear.classList.toggle('hidden', q.length === 0 && !this.currentDestination);
        clearTimeout(this.searchTimer);
        if (q.length < 2) {
          this.renderSuggestions(PRESET_DESTINATIONS);
          return;
        }
        this.searchTimer = setTimeout(() => this.fetchSuggestions(q), 280);
      });

      this.inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.moveSelection(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          this.moveSelection(-1);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (this.selectedIdx >= 0 && this.lastResults[this.selectedIdx]) {
            this.selectDestination(this.lastResults[this.selectedIdx]);
          } else {
            this.searchAndRouteTopResult();
          }
        } else if (e.key === 'Escape') {
          this.hideSuggestions();
        }
      });
    }

    // Search / Go button
    if (this.btnGo) {
      this.btnGo.addEventListener('click', () => {
        this.searchAndRouteTopResult();
      });
    }

    // Clear Destination button
    if (this.btnClear) {
      this.btnClear.addEventListener('click', () => {
        this.clearDestination();
      });
    }

    // Pick-on-Map button
    if (this.btnPickMap) {
      this.btnPickMap.addEventListener('click', () => {
        const nextState = !this.mapManager.pickMode;
        this.mapManager.setPickMode(nextState, async (lat, lng) => {
          const label = `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
          const place = { name: label, sub: 'Selected on Google Map', lat, lng };
          if (this.inputEl) this.inputEl.value = label;
          await this.selectDestination(place);
        });
      });
    }

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#map-search-overlay')) {
        this.hideSuggestions();
      }
    });
  }

  handleVehicleTypeChange(vType) {
    this.gpsTracker.setVehicleType(vType);
    this.mapManager.setVehicleType(vType);
    const profile = this.gpsTracker.getVehicleProfile();

    this.updateExternalGoogleMapsLink();
    window.notifier.showToast('info', 'Vehicle Type Updated', `Switched to ${profile.label} (Limit: ${profile.speedLimit} km/h)`);

    // Refresh routes so ETA immediately reflects new vehicle type
    this.routeRecommender.fetchRoutes();
  }

  moveSelection(delta) {
    if (!this.lastResults.length) return;
    this.selectedIdx = (this.selectedIdx + delta + this.lastResults.length) % this.lastResults.length;
    const items = this.dropdownEl.querySelectorAll('.suggestion-item');
    items.forEach((el, i) => el.classList.toggle('selected', i === this.selectedIdx));
  }

  async fetchSuggestions(query, showDropdown = true) {
    const lat = this.gpsTracker.lat || 14.22510;
    const lng = this.gpsTracker.lng || 76.39808;
    let results = [];

    // 1. Try Photon geocoder (fast, CORS-friendly, OSM-backed)
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${lat}&lon=${lng}&limit=6`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        results = (data.features || []).map(f => {
          const p = f.properties || {};
          const coords = f.geometry && f.geometry.coordinates ? f.geometry.coordinates : [lng, lat];
          const subParts = [p.street, p.city || p.town || p.county, p.state, p.country].filter(Boolean);
          return {
            name: p.name || p.street || query,
            sub: subParts.join(', ') || 'Location',
            lat: coords[1],
            lng: coords[0]
          };
        });
      }
    } catch (e) {
      console.warn('Photon search error:', e);
    }

    // 2. Fallback to Nominatim if Photon returned nothing
    if (results.length === 0) {
      try {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5`;
        const res = await fetch(url);
        if (res.ok) {
          const arr = await res.json();
          results = arr.map(item => ({
            name: item.display_name.split(',')[0],
            sub: item.display_name.split(',').slice(1, 4).join(',').trim(),
            lat: parseFloat(item.lat),
            lng: parseFloat(item.lon)
          }));
        }
      } catch (e) {
        console.warn('Nominatim search error:', e);
      }
    }

    // 3. Fallback filter of presets if offline
    if (results.length === 0) {
      const qLow = query.toLowerCase();
      results = PRESET_DESTINATIONS.filter(p =>
        p.name.toLowerCase().includes(qLow) || p.sub.toLowerCase().includes(qLow)
      );
    }

    this.lastResults = results;
    if (showDropdown) {
      this.renderSuggestions(results);
    }
  }

  renderSuggestions(results) {
    if (!this.dropdownEl) return;
    this.lastResults = results;
    this.selectedIdx = -1;

    if (!results || results.length === 0) {
      this.dropdownEl.innerHTML = `<div class="suggestion-item"><span class="suggestion-sub">No matching destinations found. Try clicking the map pin icon.</span></div>`;
      this.dropdownEl.classList.remove('hidden');
      return;
    }

    this.dropdownEl.innerHTML = results.map((r, idx) => `
      <div class="suggestion-item" data-idx="${idx}">
        <span class="suggestion-icon"><i class="fa-solid fa-location-dot"></i></span>
        <div class="suggestion-text">
          <span class="suggestion-title">${this.escapeHtml(r.name)}</span>
          <span class="suggestion-sub">${this.escapeHtml(r.sub || '')}</span>
        </div>
      </div>
    `).join('');

    this.dropdownEl.querySelectorAll('.suggestion-item').forEach(el => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.getAttribute('data-idx'), 10);
        if (!isNaN(idx) && this.lastResults[idx]) {
          this.selectDestination(this.lastResults[idx]);
        }
      });
    });

    this.dropdownEl.classList.remove('hidden');
  }

  hideSuggestions() {
    clearTimeout(this.searchTimer);
    if (this.dropdownEl) this.dropdownEl.classList.add('hidden');
  }

  async searchAndRouteTopResult() {
    this.hideSuggestions();
    const q = this.inputEl ? this.inputEl.value.trim() : '';
    if (!q) {
      window.notifier.showToast('warning', 'Enter Destination', 'Type a destination or click the pin icon to pick on Google Maps');
      return;
    }
    if (this.lastResults.length > 0 && this.currentDestination && q === this.currentDestination.name) {
      await this.routeToDestination(this.currentDestination);
      return;
    }
    await this.fetchSuggestions(q, false);
    this.hideSuggestions();
    if (this.lastResults.length > 0) {
      await this.selectDestination(this.lastResults[0]);
    } else {
      window.notifier.showToast('danger', 'Not Found', `Could not locate "${q}"`);
    }
  }

  async selectDestination(place) {
    this.currentDestination = place;
    if (this.inputEl) this.inputEl.value = place.name;
    if (this.btnClear) this.btnClear.classList.remove('hidden');
    this.hideSuggestions();

    if (this.destPill && this.destPillText) {
      this.destPillText.textContent = place.name;
      this.destPill.classList.remove('hidden');
    }

    await this.routeToDestination(place);
  }

  async routeToDestination(place) {
    const startLat = this.gpsTracker.lat;
    const startLng = this.gpsTracker.lng;
    const endLat = place.lat;
    const endLng = place.lng;

    this.mapManager.setDestinationMarker(endLat, endLng, place.name);
    this.updateExternalGoogleMapsLink();

    // Query OSRM for road-snapped primary & alternative routes
    let primaryCoords = null;
    let altCoords = null;
    let primaryDistKm = 0;
    let altDistKm = 0;
    let stepNames = [];

    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&alternatives=true&steps=true`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data.routes && data.routes.length > 0) {
          const r1 = data.routes[0];
          primaryCoords = r1.geometry.coordinates.map(c => [c[1], c[0]]);
          primaryDistKm = Math.max(0.5, r1.distance / 1000);

          if (r1.legs && r1.legs[0] && r1.legs[0].steps) {
            stepNames = r1.legs[0].steps
              .map(s => s.name)
              .filter(n => n && n.trim().length > 0);
          }

          if (data.routes.length > 1) {
            const r2 = data.routes[1];
            altCoords = r2.geometry.coordinates.map(c => [c[1], c[0]]);
            altDistKm = Math.max(0.5, r2.distance / 1000);
          }
        }
      }
    } catch (e) {
      console.warn('OSRM routing fallback:', e);
    }

    // Geometric fallback if OSRM unavailable or single route returned
    if (!primaryCoords || primaryCoords.length < 2) {
      primaryDistKm = Math.max(0.8, this.gpsTracker.calculateDistanceKm(startLat, startLng, endLat, endLng) * 1.25);
      primaryCoords = this.buildInterpolatedLine(startLat, startLng, endLat, endLng, 0.0, 12);
    }

    if (!altCoords || altCoords.length < 2) {
      altDistKm = Math.round(primaryDistKm * 1.18 * 10) / 10;
      altCoords = this.buildInterpolatedLine(startLat, startLng, endLat, endLng, 0.012, 12);
    }

    // Split primary route into 3 segments so congestion detection & test lab work cleanly
    const pSegments = this.splitCoordsIntoSegments(
      primaryCoords,
      primaryDistKm,
      [
        stepNames[0] ? `${stepNames[0]} (Entry)` : 'Origin Approach Corridor',
        stepNames[Math.floor(stepNames.length / 2)] || `Midway toward ${place.name}`,
        stepNames[stepNames.length - 1] ? `${stepNames[stepNames.length - 1]} (Approach)` : `${place.name} Approach`
      ],
      'CUST_PRI',
      [60, 45, 40]
    );

    const aSegments = this.splitCoordsIntoSegments(
      altCoords,
      altDistKm,
      [
        `Bypass Route North (Leg 1)`,
        `Bypass Link to ${place.name}`
      ],
      'CUST_ALT',
      [70, 65]
    );

    const payload = {
      origin_name: this.gpsTracker.useRealGPS ? 'Live GPS Location' : 'Current Start',
      destination_name: place.name,
      destination: { lat: endLat, lng: endLng },
      vehicle_type: this.gpsTracker.vehicleType,
      primary_name: `Primary to ${place.name}`,
      alt_name: `Bypass to ${place.name}`,
      primary_segments: pSegments,
      alternative_segments: aSegments
    };

    try {
      await fetch('/api/route/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      this.routeRecommender.selectRoute('primary');
      this.gpsTracker.setRouteWaypoints(primaryCoords, !this.gpsTracker.useRealGPS);

      const tbtInst = document.getElementById('tbt-instruction');
      const tbtNext = document.getElementById('tbt-next-road');
      if (tbtInst) tbtInst.textContent = stepNames[0] ? `Head along ${stepNames[0]}` : `Navigate toward ${place.name}`;
      if (tbtNext) tbtNext.textContent = `Destination: ${place.name} (${primaryDistKm.toFixed(1)} km)`;

      await this.refreshAllMapData();
      this.mapManager.fitToRoute(primaryCoords);

      window.notifier.showToast(
        'success',
        'Route Ready',
        `${this.gpsTracker.getVehicleProfile().label} route to ${place.name} (${primaryDistKm.toFixed(1)} km)`
      );
    } catch (e) {
      console.warn('Custom route submit error:', e);
    }
  }

  async clearDestination() {
    this.currentDestination = null;
    if (this.inputEl) this.inputEl.value = '';
    if (this.btnClear) this.btnClear.classList.add('hidden');
    if (this.btnOpenGmaps) this.btnOpenGmaps.classList.add('hidden');
    if (this.destPill) this.destPill.classList.add('hidden');
    this.hideSuggestions();

    this.mapManager.clearDestinationMarker();
    this.mapManager.clearIncidentMarker();

    await fetch('/api/route/reset', { method: 'POST', body: '{}' }).catch(() => {});
    this.routeRecommender.selectRoute('primary');
    await this.refreshAllMapData();

    if (this.routeRecommender.routesData && this.routeRecommender.routesData.primary) {
      this.gpsTracker.setRouteWaypoints(this.routeRecommender.routesData.primary.coordinates, !this.gpsTracker.useRealGPS);
    }
    this.mapManager.fitToAllSegments();
    window.notifier.showToast('info', 'Destination Cleared', 'Restored default urban traffic network');
  }

  async refreshAllMapData() {
    const segments = await this.trafficAnalyzer.fetchSegmentData();
    this.mapManager.renderRoadSegments(segments);
    const crowd = await this.trafficAnalyzer.fetchLiveTelemetry();
    this.mapManager.updateCrowdMarkers(crowd);
    const routes = await this.routeRecommender.fetchRoutes();
    if (routes) {
      this.mapManager.renderRoutes(routes, this.routeRecommender.activeRouteType);
    }
  }

  updateExternalGoogleMapsLink() {
    if (!this.btnOpenGmaps) return;
    if (!this.currentDestination) {
      this.btnOpenGmaps.classList.add('hidden');
      return;
    }
    const mode = this.gpsTracker.getVehicleProfile().gmapsMode || 'driving';
    const url = `https://www.google.com/maps/dir/?api=1&origin=${this.gpsTracker.lat.toFixed(5)},${this.gpsTracker.lng.toFixed(5)}&destination=${this.currentDestination.lat.toFixed(5)},${this.currentDestination.lng.toFixed(5)}&travelmode=${mode}`;
    this.btnOpenGmaps.href = url;
    this.btnOpenGmaps.classList.remove('hidden');
  }

  splitCoordsIntoSegments(coords, totalDistKm, names, prefix, baseSpeeds) {
    const count = names.length;
    const segments = [];
    const n = coords.length;

    for (let i = 0; i < count; i++) {
      const startIdx = Math.floor((i * (n - 1)) / count);
      const endIdx = Math.max(startIdx + 1, Math.floor(((i + 1) * (n - 1)) / count));
      const slice = coords.slice(startIdx, endIdx + 1);
      const segLen = Math.max(0.2, Math.round((totalDistKm / count) * 100) / 100);
      const baseSpd = baseSpeeds[i % baseSpeeds.length];

      segments.push({
        id: `${prefix}_${i + 1}`,
        name: names[i],
        baseline_speed: baseSpd,
        length_km: segLen,
        speed_limit: baseSpd + 10,
        coordinates: slice.length >= 2 ? slice : [coords[0], coords[coords.length - 1]]
      });
    }
    return segments;
  }

  buildInterpolatedLine(lat1, lng1, lat2, lng2, arcOffset, steps) {
    const pts = [];
    const dLat = lat2 - lat1;
    const dLng = lng2 - lng1;
    const len = Math.hypot(dLat, dLng) || 1;
    const perpLat = (-dLng / len) * arcOffset;
    const perpLng = (dLat / len) * arcOffset;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const curve = Math.sin(t * Math.PI);
      pts.push([
        lat1 + dLat * t + perpLat * curve,
        lng1 + dLng * t + perpLng * curve
      ]);
    }
    return pts;
  }

  escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
  }
}
