/**
 * MAIN APPLICATION CONTROLLER
 * Orchestrates all 8 System Modules: UI, GPS Tracking, Speedometer,
 * Crowdsource Data Collection, Traffic Analysis, Congestion Detection,
 * Route Recommendation, Notification System, Destination Search & Google Live Maps.
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Initialize Subsystems
  const speedometer = new Speedometer('speedometer-canvas');
  const gpsTracker = new GPSTracker();
  const mapManager = new TrafficMapManager('traffic-map');
  const trafficAnalyzer = new TrafficAnalyzer();
  const routeRecommender = new RouteRecommender();
  const destinationSearch = new DestinationSearchManager(
    gpsTracker,
    mapManager,
    routeRecommender,
    trafficAnalyzer
  );

  // Sync live GPS first fix with map centering & local simulation
  gpsTracker.onFirstGPSFix = async (lat, lng) => {
    mapManager.followVehicle = true;
    mapManager.centerOnCoords(lat, lng, 14);

    if (destinationSearch.currentDestination) {
      await destinationSearch.routeToDestination(destinationSearch.currentDestination);
    } else {
      await fetch('/api/simulation/relocate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng })
      }).catch(() => {});
      await destinationSearch.refreshAllMapData();
    }
  };

  // Update external Google Maps link on live GPS ticks if a destination is set
  gpsTracker.onGPSUpdate = () => {
    destinationSearch.updateExternalGoogleMapsLink();
  };

  // 2. Google Maps Settings Modal & Native SDK Handlers
  const googleModal = document.getElementById('google-settings-modal');
  const btnOpenGoogle1 = document.getElementById('btn-open-google-settings');
  const btnOpenGoogle2 = document.getElementById('btn-google-settings-tool');
  const btnCloseGoogle = document.getElementById('btn-close-google-modal');
  const btnSaveKey = document.getElementById('btn-save-google-key');
  const inputKey = document.getElementById('google-api-key-input');

  // Auto-activate native Google Maps SDK if user previously saved a key
  const initialSavedKey = localStorage.getItem('google_maps_api_key');
  if (initialSavedKey) {
    mapManager.activateNativeGoogleMaps(initialSavedKey);
  }

  function openGoogleModal() {
    if (googleModal) {
      googleModal.classList.add('active');
      const savedKey = localStorage.getItem('google_maps_api_key') || '';
      if (inputKey) inputKey.value = savedKey;
    }
  }

  function closeGoogleModal() {
    if (googleModal) googleModal.classList.remove('active');
  }

  if (btnOpenGoogle1) btnOpenGoogle1.addEventListener('click', openGoogleModal);
  if (btnOpenGoogle2) btnOpenGoogle2.addEventListener('click', openGoogleModal);
  if (btnCloseGoogle) btnCloseGoogle.addEventListener('click', closeGoogleModal);

  if (googleModal) {
    googleModal.addEventListener('click', (e) => {
      if (e.target === googleModal) closeGoogleModal();
    });
  }

  if (btnSaveKey && inputKey) {
    btnSaveKey.addEventListener('click', () => {
      const key = inputKey.value.trim();
      if (key) {
        localStorage.setItem('google_maps_api_key', key);
        mapManager.activateNativeGoogleMaps(key);
      } else {
        localStorage.removeItem('google_maps_api_key');
        mapManager.deactivateNativeGoogleMaps();
        window.notifier.showToast('info', 'Default Mode', 'Using instant Google Live Traffic tile mode');
      }
      closeGoogleModal();
    });
  }

  // 3. Charts Initialization
  let chartSegmentSpeeds = null;
  let chartSpeedHistory = null;
  const speedHistoryData = { labels: [], userSpeeds: [], networkAvg: [] };

  function initCharts() {
    const ctx1 = document.getElementById('chart-segment-speeds');
    const ctx2 = document.getElementById('chart-speed-history');

    if (ctx1) {
      chartSegmentSpeeds = new Chart(ctx1, {
        type: 'bar',
        data: {
          labels: ['Fort Rd', 'B.D. Rd', 'Challakere', 'NH-48 W', 'Ring Link'],
          datasets: [
            {
              label: 'Current Speed (km/h)',
              data: [68, 12, 38, 72, 64],
              backgroundColor: ['#22c55e', '#ef4444', '#eab308', '#22c55e', '#22c55e'],
              borderRadius: 6
            },
            {
              label: 'Baseline Speed (km/h)',
              data: [70, 45, 40, 75, 65],
              backgroundColor: 'rgba(255, 255, 255, 0.15)',
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { labels: { color: '#94a3b8', font: { family: 'Inter' } } }
          },
          scales: {
            x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.05)' } },
            y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.05)' }, max: 100 }
          }
        }
      });
    }

    if (ctx2) {
      const now = new Date();
      for (let i = 14; i >= 0; i--) {
        const t = new Date(now.getTime() - i * 2000);
        speedHistoryData.labels.push(t.toLocaleTimeString());
        speedHistoryData.userSpeeds.push(55 + Math.random() * 10);
        speedHistoryData.networkAvg.push(52);
      }

      chartSpeedHistory = new Chart(ctx2, {
        type: 'line',
        data: {
          labels: speedHistoryData.labels,
          datasets: [
            {
              label: 'Your Vehicle Speed',
              data: speedHistoryData.userSpeeds,
              borderColor: '#38bdf8',
              backgroundColor: 'rgba(56, 189, 248, 0.1)',
              fill: true,
              tension: 0.3
            },
            {
              label: 'Road Network Average',
              data: speedHistoryData.networkAvg,
              borderColor: '#94a3b8',
              borderDash: [5, 5],
              fill: false,
              tension: 0.2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { labels: { color: '#94a3b8' } }
          },
          scales: {
            x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.05)' } },
            y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.05)' }, max: 110 }
          }
        }
      });
    }
  }

  initCharts();

  // 4. Navigation View Switcher (Cockpit vs Ops vs Analytics)
  const navTabs = document.querySelectorAll('.nav-tab');
  const analyticsOverlay = document.getElementById('analytics-overlay-panel');
  const btnCloseAnalytics = document.getElementById('btn-close-analytics');

  navTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      navTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      const view = tab.getAttribute('data-view');
      document.body.classList.remove('view-ops', 'view-map-only');

      if (view === 'analytics-view') {
        if (analyticsOverlay) analyticsOverlay.classList.add('active');
      } else {
        if (analyticsOverlay) analyticsOverlay.classList.remove('active');
        if (view === 'ops-view') {
          document.body.classList.add('view-ops');
        }
      }
    });
  });

  if (btnCloseAnalytics) {
    btnCloseAnalytics.addEventListener('click', () => {
      if (analyticsOverlay) analyticsOverlay.classList.remove('active');
      navTabs.forEach(t => {
        if (t.getAttribute('data-view') === 'driver-view') t.classList.add('active');
        else t.classList.remove('active');
      });
    });
  }

  // 5. Handle Route Changes (User Accepts Reroute or clicks alternative route)
  routeRecommender.onRouteChanged = (routeType, selectedRoute) => {
    if (selectedRoute && selectedRoute.coordinates) {
      gpsTracker.setRouteWaypoints(selectedRoute.coordinates, !gpsTracker.useRealGPS);
      mapManager.renderRoutes(routeRecommender.routesData, routeType);

      const tbtInstruction = document.getElementById('tbt-instruction');
      const tbtNextRoad = document.getElementById('tbt-next-road');
      if (routeType === 'alternative') {
        if (tbtInstruction) tbtInstruction.textContent = `Rerouted via ${selectedRoute.name}`;
        if (tbtNextRoad) tbtNextRoad.textContent = "Bypassing primary corridor congestion";
      } else {
        if (tbtInstruction) tbtInstruction.textContent = `Continue on ${selectedRoute.name}`;
        if (tbtNextRoad) tbtNextRoad.textContent = destinationSearch.currentDestination
          ? `Heading to ${destinationSearch.currentDestination.name}`
          : "Monitoring road flow ahead";
      }
    }
  };

  // 6. Initial Data Loading
  async function loadInitialData() {
    const routes = await routeRecommender.fetchRoutes();
    if (routes && routes.primary && routes.primary.coordinates) {
      gpsTracker.setRouteWaypoints(routes.primary.coordinates);
      mapManager.renderRoutes(routes, 'primary');
    }

    const segments = await trafficAnalyzer.fetchSegmentData();
    mapManager.renderRoadSegments(segments);

    const crowd = await trafficAnalyzer.fetchLiveTelemetry();
    mapManager.updateCrowdMarkers(crowd);
  }

  loadInitialData();

  // 7. Fast Animation Loop (every ~16ms) for vehicle movement and speedometer
  let lastTime = performance.now();
  function animationLoop(now) {
    const dtSeconds = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    const primarySegIds = (routeRecommender.routesData && routeRecommender.routesData.primary)
      ? (routeRecommender.routesData.primary.segments || [])
      : ['SEG_CENTRAL_AVE'];

    const isCongested = (routeRecommender.activeRouteType === 'primary') &&
                        trafficAnalyzer.activeCongestions.some(c => primarySegIds.includes(c.id));

    const speedLimit = gpsTracker.getVehicleProfile().speedLimit;
    gpsTracker.updateSimulation(dtSeconds, speedLimit, isCongested);

    // Update Speedometer Gauge
    speedometer.setSpeed(gpsTracker.speed, speedLimit, gpsTracker.isDriving || gpsTracker.useRealGPS);

    // Update User Car position & orientation
    mapManager.updateUserPosition(gpsTracker.lat, gpsTracker.lng, gpsTracker.heading);

    // Dynamic Turn-by-Turn Card Distance Countdown
    const tbtDistEl = document.getElementById('tbt-distance');
    if (tbtDistEl && gpsTracker.waypoints.length > 1) {
      const p2 = gpsTracker.waypoints[Math.min(gpsTracker.currentWaypointIndex + 1, gpsTracker.waypoints.length - 1)];
      const dKm = gpsTracker.calculateDistanceKm(gpsTracker.lat, gpsTracker.lng, p2[0], p2[1]);
      const meters = Math.round(dKm * 1000);
      tbtDistEl.textContent = meters > 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`;
    }

    requestAnimationFrame(animationLoop);
  }
  requestAnimationFrame(animationLoop);

  // 8. Periodic Polling & Analytics Refresh Loop (every 2.0s)
  setInterval(async () => {
    const segments = await trafficAnalyzer.fetchSegmentData();
    mapManager.renderRoadSegments(segments);

    const crowd = await trafficAnalyzer.fetchLiveTelemetry();
    mapManager.updateCrowdMarkers(crowd);

    const routes = await routeRecommender.fetchRoutes();
    if (routes) {
      mapManager.renderRoutes(routes, routeRecommender.activeRouteType);

      if (routes.recommendation && routes.recommendation.active) {
        const pt = routes.recommendation.incident_point || [14.22611, 76.40737];
        mapManager.showIncidentMarker(pt[0], pt[1], routes.recommendation.reason);
      } else {
        mapManager.clearIncidentMarker();
      }
    }

    if (chartSegmentSpeeds && segments.length > 0) {
      chartSegmentSpeeds.data.labels = segments.map(s => s.name.split(' ')[0]);
      chartSegmentSpeeds.data.datasets[0].data = segments.map(s => s.current_speed);
      chartSegmentSpeeds.data.datasets[0].backgroundColor = segments.map(s => s.color);
      chartSegmentSpeeds.data.datasets[1].data = segments.map(s => s.baseline_speed);
      chartSegmentSpeeds.update('none');
    }

    if (chartSpeedHistory) {
      const timeStr = new Date().toLocaleTimeString();
      speedHistoryData.labels.push(timeStr);
      speedHistoryData.userSpeeds.push(Math.round(gpsTracker.speed));

      const avg = segments.length > 0 ? (segments.reduce((a, b) => a + b.current_speed, 0) / segments.length) : 50;
      speedHistoryData.networkAvg.push(Math.round(avg));

      if (speedHistoryData.labels.length > 20) {
        speedHistoryData.labels.shift();
        speedHistoryData.userSpeeds.shift();
        speedHistoryData.networkAvg.shift();
      }
      chartSpeedHistory.update('none');

      const kpiSpeed = document.getElementById('kpi-avg-speed');
      if (kpiSpeed) kpiSpeed.innerHTML = `${Math.round(avg * 10) / 10} <small>km/h</small>`;
    }
  }, 2000);
});
