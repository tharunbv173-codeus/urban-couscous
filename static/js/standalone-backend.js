/**
 * STANDALONE CLIENT-SIDE TRAFFIC ENGINE FALLBACK
 * Enables 100% full functionality when hosted on static platforms like GitHub Pages
 * (no Python server required), while seamlessly using server.py when running locally.
 */

(function () {
  const origFetch = window.fetch.bind(window);
  const isKnownStaticHost =
    window.location.protocol === 'file:' ||
    window.location.hostname.endsWith('github.io') ||
    window.location.hostname.endsWith('netlify.app') ||
    window.location.hostname.endsWith('vercel.app');

  let staticMode = isKnownStaticHost;

  const PROFILES = {
    car: { speed_factor: 1.0, congestion_penalty: 1.0 },
    bike: { speed_factor: 0.95, congestion_penalty: 0.75 },
    suv: { speed_factor: 1.02, congestion_penalty: 1.05 },
    truck: { speed_factor: 0.72, congestion_penalty: 1.35 },
    bus: { speed_factor: 0.78, congestion_penalty: 1.25 },
    emergency: { speed_factor: 1.25, congestion_penalty: 0.55 }
  };

  class ClientTrafficEngine {
    constructor() {
      this.vehicleType = 'car';
      this.selfLat = 14.228721;
      this.selfLng = 76.391558;
      this.centerLat = 14.228721;
      this.centerLng = 76.391558;
      this.totalReports = 0;
      this.incidents = {};
      this.activeReports = [];
      this.customSegments = null;
      this.customMeta = null;

      this.defaultSegments = [
        {
          id: 'SEG_METRO_CORRIDOR',
          name: 'Fort Road – Gandhi Circle',
          baseline_speed: 60.0,
          length_km: 1.8,
          speed_limit: 60.0,
          coordinates: [
            [14.228721, 76.391558],
            [14.22651, 76.39596],
            [14.22510, 76.39808],
            [14.22337, 76.39850]
          ]
        },
        {
          id: 'SEG_CENTRAL_AVE',
          name: 'B.D. Road (City Commercial Center)',
          baseline_speed: 40.0,
          length_km: 1.4,
          speed_limit: 45.0,
          coordinates: [
            [14.22337, 76.39850],
            [14.22498, 76.39934],
            [14.22590, 76.39941],
            [14.22654, 76.40190],
            [14.22611, 76.40737]
          ]
        },
        {
          id: 'SEG_DOWNTOWN_HUB',
          name: 'Challakere Road (NH-150A)',
          baseline_speed: 50.0,
          length_km: 1.6,
          speed_limit: 60.0,
          coordinates: [
            [14.22611, 76.40737],
            [14.22879, 76.40846],
            [14.23096, 76.40984],
            [14.23498, 76.41104],
            [14.24001, 76.41353],
            [14.24213, 76.41603]
          ]
        },
        {
          id: 'SEG_OUTER_RING_N',
          name: 'Chitradurga Western Bypass (NH-48)',
          baseline_speed: 75.0,
          length_km: 6.2,
          speed_limit: 80.0,
          coordinates: [
            [14.228721, 76.391558],
            [14.22940, 76.37961],
            [14.22762, 76.37177],
            [14.23380, 76.37378],
            [14.23818, 76.37895]
          ]
        },
        {
          id: 'SEG_RIVERSIDE_PKWY',
          name: 'NH-48 – Challakere Ring Link',
          baseline_speed: 70.0,
          length_km: 5.2,
          speed_limit: 80.0,
          coordinates: [
            [14.23818, 76.37895],
            [14.23642, 76.38365],
            [14.23558, 76.40687],
            [14.23377, 76.41068],
            [14.24213, 76.41603]
          ]
        },
        {
          id: 'SEG_SOUTHERN_LINK',
          name: 'Holalkere – Hiriyur NH-48 Connector',
          baseline_speed: 65.0,
          length_km: 4.8,
          speed_limit: 70.0,
          coordinates: [
            [14.228721, 76.391558],
            [14.22039, 76.39959],
            [14.21782, 76.41596],
            [14.22611, 76.40737]
          ]
        }
      ];

      this.vehicles = [];
      this.initVehicles();
      setInterval(() => this.stepSimulation(), 2000);
    }

    activeDefs() {
      return this.customSegments || this.defaultSegments;
    }

    initVehicles() {
      const defs = this.activeDefs();
      const types = ['Car', 'Bike', 'SUV', 'Taxi', 'Van', 'Bus'];
      this.vehicles = [];
      for (let i = 1; i <= 24; i++) {
        const seg = defs[i % defs.length];
        const vType = types[i % types.length];
        const pt = seg.coordinates[Math.floor(Math.random() * seg.coordinates.length)];
        this.vehicles.push({
          id: `CROWD-${vType.slice(0, 2).toUpperCase()}-${100 + i}`,
          type: vType,
          segment_id: seg.id,
          progress: Math.random() * 0.9,
          speed: Math.max(18, seg.baseline_speed + (Math.random() * 14 - 7)),
          heading: 45,
          lat: pt[0] + (Math.random() - 0.5) * 0.002,
          lng: pt[1] + (Math.random() - 0.5) * 0.002,
          status: 'normal'
        });
      }
    }

    stepSimulation() {
      if (!staticMode) return;
      const now = Date.now() / 1000;
      const defs = this.activeDefs();
      const map = Object.fromEntries(defs.map(s => [s.id, s]));

      this.vehicles.forEach(v => {
        const seg = map[v.segment_id] || defs[0];
        v.segment_id = seg.id;
        const inc = this.incidents[seg.id];
        if (inc) {
          v.speed = Math.max(5, seg.baseline_speed * inc.speed_factor + (Math.random() * 6 - 3));
        } else {
          v.speed = Math.max(18, seg.baseline_speed + (Math.random() * 14 - 7));
        }
        const coords = seg.coordinates;
        if (coords && coords.length >= 2) {
          const step = ((v.speed / 3600) * 2.0) / Math.max(seg.length_km, 0.5);
          v.progress = (v.progress + step) % 1.0;
          const fIdx = v.progress * (coords.length - 1);
          const i0 = Math.floor(fIdx);
          const i1 = Math.min(i0 + 1, coords.length - 1);
          const frac = fIdx - i0;
          v.lat = coords[i0][0] + (coords[i1][0] - coords[i0][0]) * frac;
          v.lng = coords[i0][1] + (coords[i1][1] - coords[i0][1]) * frac;
        }
        this.activeReports.push({
          vehicle_id: v.id,
          segment_id: v.segment_id,
          speed: v.speed,
          timestamp: now
        });
        this.totalReports++;
      });

      const cutoff = now - 90;
      this.activeReports = this.activeReports.filter(r => r.timestamp >= cutoff);
    }

    getSegmentStatus() {
      const now = Date.now() / 1000;
      const cutoff = now - 60;
      const profile = PROFILES[this.vehicleType] || PROFILES.car;

      return this.activeDefs().map(seg => {
        const recent = this.activeReports.filter(r => r.segment_id === seg.id && r.timestamp >= cutoff);
        const inc = this.incidents[seg.id] || null;
        let avgSpeed;
        let count;

        if (inc) {
          avgSpeed = Math.max(4, seg.baseline_speed * inc.speed_factor + (Math.random() * 3 - 1.5));
          count = Math.max(recent.length, 6);
        } else if (recent.length > 0) {
          avgSpeed = recent.reduce((a, b) => a + b.speed, 0) / recent.length;
          count = recent.length;
        } else {
          avgSpeed = seg.baseline_speed + (Math.random() * 6 - 3);
          count = 3;
        }

        const dropPct = Math.max(0, (1 - avgSpeed / Math.max(seg.baseline_speed, 1)) * 100);
        let status = 'FREE FLOW';
        let severity = 'normal';
        let color = '#22c55e';
        if (avgSpeed < 12 || dropPct >= 75) {
          status = 'GRIDLOCK';
          severity = 'severe';
          color = '#ef4444';
        } else if (avgSpeed < 25 || dropPct >= 50) {
          status = 'HEAVY CONGESTION';
          severity = 'heavy';
          color = '#f97316';
        } else if (avgSpeed < 40 || dropPct >= 25) {
          status = 'MODERATE SLOWDOWN';
          severity = 'moderate';
          color = '#eab308';
        }

        let eff = avgSpeed * profile.speed_factor;
        if (severity === 'heavy' || severity === 'severe') {
          eff = Math.max(4, eff / profile.congestion_penalty);
        }
        const travelTimeMin = (seg.length_km / Math.max(eff, 3)) * 60;
        const mid = seg.coordinates[Math.floor(seg.coordinates.length / 2)] || [this.centerLat, this.centerLng];

        return {
          id: seg.id,
          name: seg.name,
          baseline_speed: Math.round(seg.baseline_speed * 10) / 10,
          speed_limit: Math.round(seg.speed_limit * 10) / 10,
          current_speed: Math.round(avgSpeed * 10) / 10,
          length_km: Math.round(seg.length_km * 100) / 100,
          vehicle_count: count,
          speed_drop_pct: Math.round(dropPct * 10) / 10,
          status,
          severity,
          color,
          travel_time_min: Math.round(travelTimeMin * 10) / 10,
          incident: inc,
          midpoint: mid,
          coordinates: seg.coordinates
        };
      });
    }

    computeRoutes() {
      const list = this.getSegmentStatus();
      const map = Object.fromEntries(list.map(s => [s.id, s]));
      const primaryIds = this.customMeta ? this.customMeta.primary_ids : ['SEG_METRO_CORRIDOR', 'SEG_CENTRAL_AVE', 'SEG_DOWNTOWN_HUB'];
      const altIds = this.customMeta ? this.customMeta.alt_ids : ['SEG_OUTER_RING_N', 'SEG_RIVERSIDE_PKWY'];
      const primaryName = this.customMeta ? this.customMeta.primary_name : 'Primary Route (B.D. Road – Challakere Rd)';
      const altName = this.customMeta ? this.customMeta.alt_name : 'Alternative Route (NH-48 Chitradurga Bypass)';

      const pSegs = primaryIds.map(id => map[id]).filter(Boolean);
      const aSegs = altIds.map(id => map[id]).filter(Boolean);

      const pDist = pSegs.reduce((a, s) => a + s.length_km, 0);
      const pTime = pSegs.reduce((a, s) => a + s.travel_time_min, 0);
      const pCongested = pSegs.filter(s => s.severity === 'heavy' || s.severity === 'severe');

      const aDist = aSegs.reduce((a, s) => a + s.length_km, 0);
      const aTime = aSegs.reduce((a, s) => a + s.travel_time_min, 0);
      const timeSaved = Math.round((pTime - aTime) * 10) / 10;

      let recommendation = null;
      if (pCongested.length > 0 && timeSaved > 0) {
        const names = pCongested.map(s => s.name).join(', ');
        recommendation = {
          active: true,
          recommended_route: altName,
          time_saved_min: timeSaved,
          current_eta_min: Math.round(pTime * 10) / 10,
          alt_eta_min: Math.round(aTime * 10) / 10,
          bottleneck_segment: names,
          incident_point: pCongested[0].midpoint,
          reason: `Heavy congestion detected on ${names}. Average speeds under 15 km/h. Switching to ${altName} saves ${timeSaved} mins.`
        };
      }

      return {
        vehicle_type: this.vehicleType,
        is_custom_route: Boolean(this.customMeta),
        destination_name: this.customMeta ? this.customMeta.destination_name : null,
        primary: {
          name: primaryName,
          distance_km: Math.round(pDist * 10) / 10,
          eta_min: Math.round(pTime * 10) / 10,
          segments: primaryIds,
          coordinates: pSegs.flatMap(s => s.coordinates),
          has_congestion: pCongested.length > 0,
          congested_segments: pCongested.map(s => s.name)
        },
        alternative: {
          name: altName,
          distance_km: Math.round(aDist * 10) / 10,
          eta_min: Math.round(aTime * 10) / 10,
          segments: altIds,
          coordinates: aSegs.flatMap(s => s.coordinates),
          time_saved_min: timeSaved
        },
        recommendation
      };
    }

    handleApi(url, options = {}) {
      const path = url.split('?')[0];
      let body = {};
      if (options.body && typeof options.body === 'string') {
        try {
          body = JSON.parse(options.body);
        } catch (_) {}
      }

      if (path === '/api/status') {
        return {
          status: 'online',
          mode: 'standalone-browser',
          vehicle_type: this.vehicleType,
          self_location: { lat: this.selfLat, lng: this.selfLng, city: 'Chitradurga, Karnataka' },
          active_crowd_vehicles: this.vehicles.length,
          total_reports_ingested: this.totalReports,
          active_incidents: Object.keys(this.incidents).length
        };
      }
      if (path === '/api/segments') {
        return { segments: this.getSegmentStatus() };
      }
      if (path === '/api/routes') {
        return this.computeRoutes();
      }
      if (path === '/api/telemetry/live') {
        return { vehicles: this.vehicles, count: this.vehicles.length };
      }
      if (path === '/api/telemetry/report') {
        if (body.lat != null && body.lng != null) {
          this.selfLat = body.lat;
          this.selfLng = body.lng;
        }
        this.activeReports.push({ ...body, timestamp: Date.now() / 1000 });
        this.totalReports++;
        return { status: 'received', vehicle_id: body.vehicle_id };
      }
      if (path === '/api/vehicle-type') {
        if (PROFILES[body.vehicle_type]) this.vehicleType = body.vehicle_type;
        return { status: 'updated', vehicle_type: this.vehicleType };
      }
      if (path === '/api/simulation/relocate') {
        const lat = Number(body.lat);
        const lng = Number(body.lng);
        if (!isNaN(lat) && !isNaN(lng)) {
          const dLat = lat - this.centerLat;
          const dLng = lng - this.centerLng;
          this.selfLat = lat;
          this.selfLng = lng;
          this.centerLat = lat;
          this.centerLng = lng;
          if (!this.customSegments) {
            this.defaultSegments = this.defaultSegments.map(s => ({
              ...s,
              coordinates: s.coordinates.map(c => [c[0] + dLat, c[1] + dLng])
            }));
          }
          this.initVehicles();
        }
        return { status: 'relocated', lat: this.centerLat, lng: this.centerLng };
      }
      if (path === '/api/route/custom') {
        this.incidents = {};
        if (PROFILES[body.vehicle_type]) this.vehicleType = body.vehicle_type;
        const pSegs = body.primary_segments || [];
        const aSegs = body.alternative_segments || [];
        if (pSegs.length || aSegs.length) {
          this.customSegments = [...pSegs, ...aSegs];
          this.customMeta = {
            destination_name: body.destination_name || 'Destination',
            primary_ids: pSegs.map(s => s.id),
            primary_name: body.primary_name || 'Primary Route',
            alt_ids: aSegs.map(s => s.id),
            alt_name: body.alt_name || 'Alternative Bypass Route'
          };
          this.initVehicles();
        }
        return { status: 'custom_route_active', routes: this.computeRoutes() };
      }
      if (path === '/api/route/reset') {
        this.customSegments = null;
        this.customMeta = null;
        this.incidents = {};
        this.initVehicles();
        return { status: 'reset', routes: this.computeRoutes() };
      }
      if (path === '/api/incident/inject') {
        let segId = body.segment_id;
        if (!segId) {
          segId = this.customMeta && this.customMeta.primary_ids.length
            ? this.customMeta.primary_ids[Math.min(1, this.customMeta.primary_ids.length - 1)]
            : 'SEG_CENTRAL_AVE';
        }
        this.incidents[segId] = {
          type: body.type || 'accident',
          speed_factor: body.speed_factor || 0.15,
          created_at: Date.now() / 1000
        };
        return { status: 'incident_injected', segment_id: segId };
      }
      if (path === '/api/incident/clear') {
        if (body.segment_id) delete this.incidents[body.segment_id];
        else this.incidents = {};
        return { status: 'cleared' };
      }
      return { status: 'ok' };
    }
  }

  const clientEngine = new ClientTrafficEngine();

  function jsonResponse(obj) {
    return new Response(JSON.stringify(obj), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  window.fetch = async function (resource, options) {
    const url = typeof resource === 'string' ? resource : (resource && resource.url) || '';
    const isApi = url.startsWith('/api/') || url.includes('/api/');
    if (!isApi) {
      return origFetch(resource, options);
    }

    const apiPath = url.slice(url.indexOf('/api/'));
    if (staticMode) {
      return jsonResponse(clientEngine.handleApi(apiPath, options));
    }

    try {
      const res = await origFetch(resource, options);
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        staticMode = true;
        return jsonResponse(clientEngine.handleApi(apiPath, options));
      }
      return res;
    } catch (_) {
      staticMode = true;
      return jsonResponse(clientEngine.handleApi(apiPath, options));
    }
  };
})();
