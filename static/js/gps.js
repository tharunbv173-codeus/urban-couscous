/**
 * MODULE 2: GPS LOCATION, VEHICLE PROFILES & LIVE TRACKING
 * Supports high-accuracy HTML5 Device GPS (with speed/heading fallback calculation)
 * and urban road-corridor simulation tailored by vehicle type.
 */

const VEHICLE_PROFILES = {
  car: {
    id: 'car',
    label: 'Car',
    icon: 'fa-car-side',
    speedLimit: 70,
    defaultCruise: 65,
    maxSlider: 110,
    speedFactor: 1.0,
    congestionPenalty: 1.0,
    gmapsMode: 'driving'
  },
  bike: {
    id: 'bike',
    label: 'Bike',
    icon: 'fa-motorcycle',
    speedLimit: 60,
    defaultCruise: 55,
    maxSlider: 95,
    speedFactor: 0.95,
    congestionPenalty: 0.75,
    gmapsMode: 'two_wheeler'
  },
  suv: {
    id: 'suv',
    label: 'SUV',
    icon: 'fa-car',
    speedLimit: 75,
    defaultCruise: 70,
    maxSlider: 115,
    speedFactor: 1.02,
    congestionPenalty: 1.05,
    gmapsMode: 'driving'
  },
  truck: {
    id: 'truck',
    label: 'Truck',
    icon: 'fa-truck',
    speedLimit: 55,
    defaultCruise: 48,
    maxSlider: 75,
    speedFactor: 0.72,
    congestionPenalty: 1.35,
    gmapsMode: 'driving'
  },
  bus: {
    id: 'bus',
    label: 'Bus',
    icon: 'fa-bus',
    speedLimit: 60,
    defaultCruise: 50,
    maxSlider: 80,
    speedFactor: 0.78,
    congestionPenalty: 1.25,
    gmapsMode: 'transit'
  },
  emergency: {
    id: 'emergency',
    label: 'Emergency',
    icon: 'fa-truck-medical',
    speedLimit: 90,
    defaultCruise: 85,
    maxSlider: 130,
    speedFactor: 1.25,
    congestionPenalty: 0.55,
    gmapsMode: 'driving'
  }
};

class GPSTracker {
  constructor() {
    this.useRealGPS = false;
    this.isDriving = false;
    this.watchId = null;
    this.hasFirstFix = false;

    // Vehicle state
    this.vehicleId = "USER-" + Math.floor(1000 + Math.random() * 9000);
    this.vehicleType = "car";
    this.lat = 14.228721;
    this.lng = 76.391558;
    this.prevFix = null;
    this.speed = 0; // km/h
    this.targetCruisingSpeed = 65; // from slider
    this.heading = 78; // degrees
    this.accuracy = 3.5; // meters
    this.currentSegmentId = "SEG_METRO_CORRIDOR";
    this.currentRoadName = "Fort Road, Chitradurga";
    this.speedLimit = 70;

    // Route Waypoints for Simulation Drive
    this.waypoints = [];
    this.currentWaypointIndex = 0;
    this.waypointProgress = 0.0;

    // Callbacks
    this.onFirstGPSFix = null;
    this.onGPSUpdate = null;
    this.onVehicleTypeChanged = null;

    // Telemetry reporting interval
    this.lastReportTime = 0;

    this.bindControls();
  }

  getVehicleProfile() {
    return VEHICLE_PROFILES[this.vehicleType] || VEHICLE_PROFILES.car;
  }

  setVehicleType(type) {
    if (!VEHICLE_PROFILES[type]) return;
    this.vehicleType = type;
    const profile = VEHICLE_PROFILES[type];
    this.speedLimit = profile.speedLimit;
    this.targetCruisingSpeed = profile.defaultCruise;

    // Update throttle slider
    const speedSlider = document.getElementById('vehicle-speed-slider');
    const sliderValDisplay = document.getElementById('slider-speed-val');
    if (speedSlider) {
      speedSlider.max = profile.maxSlider;
      speedSlider.value = profile.defaultCruise;
    }
    if (sliderValDisplay) {
      sliderValDisplay.textContent = `${profile.defaultCruise} km/h`;
    }

    // Update Cockpit vehicle label
    const vLabel = document.getElementById('hud-vehicle-type-label');
    if (vLabel) {
      vLabel.innerHTML = `<i class="fa-solid ${profile.icon}"></i> ${profile.label}`;
    }

    // Notify backend
    fetch('/api/vehicle-type', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vehicle_type: type })
    }).catch(() => {});

    if (this.onVehicleTypeChanged) {
      this.onVehicleTypeChanged(type, profile);
    }
  }

  setRouteWaypoints(coords, resetPosition = true) {
    this.waypoints = coords || [];
    this.currentWaypointIndex = 0;
    this.waypointProgress = 0.0;
    if (resetPosition && !this.useRealGPS && this.waypoints.length > 0) {
      this.lat = this.waypoints[0][0];
      this.lng = this.waypoints[0][1];
      if (this.waypoints.length > 1) {
        this.heading = this.calculateBearing(
          this.waypoints[0][0], this.waypoints[0][1],
          this.waypoints[1][0], this.waypoints[1][1]
        );
      }
    }
  }

  bindControls() {
    const btnToggleDrive = document.getElementById('btn-toggle-drive');
    const btnToggleRealGps = document.getElementById('btn-toggle-real-gps');
    const btnResetDrive = document.getElementById('btn-reset-drive');
    const speedSlider = document.getElementById('vehicle-speed-slider');
    const sliderValDisplay = document.getElementById('slider-speed-val');

    if (btnToggleDrive) {
      btnToggleDrive.addEventListener('click', () => {
        if (this.useRealGPS) {
          this.disableRealGPS();
        }
        this.isDriving = !this.isDriving;
        btnToggleDrive.classList.toggle('active-drive', this.isDriving);
        const icon = btnToggleDrive.querySelector('i');
        const text = document.getElementById('drive-btn-text');

        if (this.isDriving) {
          icon.className = 'fa-solid fa-pause';
          text.textContent = 'Pause Drive';
          window.notifier.showToast('info', 'Drive Started', `${this.getVehicleProfile().label} navigation simulation in progress`);
        } else {
          icon.className = 'fa-solid fa-play';
          text.textContent = 'Resume Drive';
        }
      });
    }

    if (btnResetDrive) {
      btnResetDrive.addEventListener('click', () => {
        this.currentWaypointIndex = 0;
        this.waypointProgress = 0.0;
        if (this.waypoints.length > 0 && !this.useRealGPS) {
          this.lat = this.waypoints[0][0];
          this.lng = this.waypoints[0][1];
        }
        this.speed = 0;
        window.notifier.showToast('info', 'Drive Reset', 'Vehicle repositioned to route starting point');
      });
    }

    if (btnToggleRealGps) {
      btnToggleRealGps.addEventListener('click', () => {
        this.toggleRealGPS();
      });
    }

    if (speedSlider) {
      speedSlider.addEventListener('input', (e) => {
        this.targetCruisingSpeed = parseFloat(e.target.value);
        if (sliderValDisplay) {
          sliderValDisplay.textContent = `${this.targetCruisingSpeed} km/h`;
        }
      });
    }
  }

  enableRealGPS(onFixCallback = null) {
    if (this.useRealGPS) {
      if (onFixCallback) onFixCallback(this.lat, this.lng);
      return;
    }
    this.toggleRealGPS(onFixCallback);
  }

  toggleRealGPS(onFixCallback = null) {
    const btn = document.getElementById('btn-toggle-real-gps');
    const badge = document.getElementById('gps-source-badge');
    const originChip = document.getElementById('origin-mode-chip');
    const gpsOriginBtn = document.getElementById('btn-use-gps-origin');

    if (!this.useRealGPS) {
      if (!navigator.geolocation) {
        window.notifier.showToast('danger', 'GPS Error', 'Geolocation is not supported by your browser');
        return;
      }

      this.hasFirstFix = false;
      this.prevFix = null;
      this.useRealGPS = true;

      if (btn) btn.classList.add('btn-primary');
      if (gpsOriginBtn) gpsOriginBtn.classList.add('active');
      if (originChip) originChip.textContent = 'LIVE GPS';
      if (badge) {
        badge.textContent = 'LIVE GPS LOCK...';
        badge.style.color = '#fbbf24';
      }

      const handleSuccess = (pos) => {
        this.handleDeviceLocation(pos);
        if (badge) {
          badge.textContent = 'LIVE DEVICE GPS';
          badge.style.color = '#34d399';
        }
        if (onFixCallback && !this.hasFirstFix) {
          onFixCallback(pos.coords.latitude, pos.coords.longitude);
        }
      };

      const handleErr = (err) => {
        console.warn('Geolocation error:', err);
        window.notifier.showToast('warning', 'GPS Notice', 'Location permission denied or unavailable. Using simulated GPS.');
        this.disableRealGPS();
      };

      navigator.geolocation.getCurrentPosition(handleSuccess, handleErr, {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000
      });

      this.watchId = navigator.geolocation.watchPosition(handleSuccess, (err) => {
        console.warn('GPS watch warning:', err);
      }, {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 15000
      });

      window.notifier.showToast('info', 'GPS Requested', 'Acquiring live device GPS coordinates...');
    } else {
      this.disableRealGPS();
    }
  }

  disableRealGPS() {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this.useRealGPS = false;
    this.hasFirstFix = false;

    const btn = document.getElementById('btn-toggle-real-gps');
    const badge = document.getElementById('gps-source-badge');
    const originChip = document.getElementById('origin-mode-chip');
    const gpsOriginBtn = document.getElementById('btn-use-gps-origin');

    if (btn) btn.classList.remove('btn-primary');
    if (gpsOriginBtn) gpsOriginBtn.classList.remove('active');
    if (originChip) originChip.textContent = 'GPS';
    if (badge) {
      badge.textContent = 'SIMULATED GPS';
      badge.style.color = '#93c5fd';
    }
    window.notifier.showToast('info', 'Simulation Mode', 'Switched to route drive simulation');
  }

  handleDeviceLocation(pos) {
    const { latitude, longitude, speed, heading, accuracy } = pos.coords;
    const nowMs = pos.timestamp || Date.now();

    // Compute fallback speed & heading from consecutive GPS fixes when browser returns null
    if (this.prevFix) {
      const dtHours = (nowMs - this.prevFix.time) / 3600000;
      const distKm = this.calculateDistanceKm(this.prevFix.lat, this.prevFix.lng, latitude, longitude);

      if (speed !== null && !isNaN(speed)) {
        this.speed = speed * 3.6;
      } else if (dtHours > 0.0001 && distKm > 0.002) {
        this.speed = Math.min(130, distKm / dtHours);
      } else {
        this.speed = 0;
      }

      if (heading !== null && !isNaN(heading)) {
        this.heading = heading;
      } else if (distKm > 0.002) {
        this.heading = this.calculateBearing(this.prevFix.lat, this.prevFix.lng, latitude, longitude);
      }
    } else {
      this.speed = (speed !== null && !isNaN(speed)) ? speed * 3.6 : 0;
      this.heading = (heading !== null && !isNaN(heading)) ? heading : this.heading;
    }

    this.prevFix = { lat: latitude, lng: longitude, time: nowMs };
    this.lat = latitude;
    this.lng = longitude;
    this.accuracy = accuracy || 10;

    if (!this.hasFirstFix) {
      this.hasFirstFix = true;
      window.notifier.showToast('success', 'Live GPS Locked', `Location: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`);
      if (this.onFirstGPSFix) {
        this.onFirstGPSFix(latitude, longitude);
      }
    }

    if (this.onGPSUpdate) {
      this.onGPSUpdate(latitude, longitude, this.speed, this.heading);
    }

    this.reportTelemetry();
    this.updateHUDReadout();
  }

  /**
   * Simulation Drive Tick (called in main animation loop)
   */
  updateSimulation(dtSeconds, activeSegmentSpeedLimit = null, isCongestedSegment = false) {
    if (this.useRealGPS) return;

    const profile = this.getVehicleProfile();
    const limit = activeSegmentSpeedLimit || profile.speedLimit;

    if (!this.isDriving || this.waypoints.length < 2) {
      this.speed = Math.max(0, this.speed - (25 * dtSeconds));
      this.updateHUDReadout();
      return;
    }

    let desiredSpeed = this.targetCruisingSpeed;
    if (isCongestedSegment) {
      const jamCap = Math.max(6, (limit * 0.2) / profile.congestionPenalty);
      desiredSpeed = Math.min(desiredSpeed, jamCap);
    }

    if (this.speed < desiredSpeed) {
      this.speed = Math.min(desiredSpeed, this.speed + (18 * dtSeconds));
    } else if (this.speed > desiredSpeed) {
      this.speed = Math.max(desiredSpeed, this.speed - (28 * dtSeconds));
    }

    const distTraversedKm = (this.speed / 3600) * dtSeconds;

    if (this.currentWaypointIndex < this.waypoints.length - 1) {
      const p1 = this.waypoints[this.currentWaypointIndex];
      const p2 = this.waypoints[this.currentWaypointIndex + 1];
      const segDistanceKm = this.calculateDistanceKm(p1[0], p1[1], p2[0], p2[1]);

      if (segDistanceKm > 0.0001) {
        this.waypointProgress += distTraversedKm / segDistanceKm;

        while (this.waypointProgress >= 1.0 && this.currentWaypointIndex < this.waypoints.length - 1) {
          this.waypointProgress -= 1.0;
          this.currentWaypointIndex++;
          if (this.currentWaypointIndex >= this.waypoints.length - 1) {
            this.currentWaypointIndex = 0;
            this.waypointProgress = 0.0;
            window.notifier.showToast('success', 'Destination Reached', 'Restarting route loop');
            break;
          }
        }

        const curP1 = this.waypoints[this.currentWaypointIndex];
        const curP2 = this.waypoints[Math.min(this.currentWaypointIndex + 1, this.waypoints.length - 1)];

        this.lat = curP1[0] + (curP2[0] - curP1[0]) * this.waypointProgress;
        this.lng = curP1[1] + (curP2[1] - curP1[1]) * this.waypointProgress;
        this.heading = this.calculateBearing(curP1[0], curP1[1], curP2[0], curP2[1]);
      } else {
        this.currentWaypointIndex++;
      }
    }

    const now = Date.now();
    if (now - this.lastReportTime > 1500) {
      this.lastReportTime = now;
      this.reportTelemetry();
    }

    this.updateHUDReadout();
  }

  updateHUDReadout() {
    const elLat = document.getElementById('hud-lat');
    const elLng = document.getElementById('hud-lng');
    const elHeading = document.getElementById('hud-heading');
    const elAccuracy = document.getElementById('hud-accuracy');
    const elTime = document.getElementById('hud-time');

    if (elLat) elLat.textContent = this.lat.toFixed(4);
    if (elLng) elLng.textContent = this.lng.toFixed(4);
    if (elHeading) elHeading.textContent = `${Math.round(this.heading)}°`;
    if (elAccuracy) elAccuracy.textContent = `± ${this.accuracy.toFixed(1)}m`;
    if (elTime) elTime.textContent = new Date().toLocaleTimeString();
  }

  reportTelemetry() {
    const payload = {
      vehicle_id: this.vehicleId,
      vehicle_type: this.vehicleType,
      segment_id: this.currentSegmentId,
      lat: this.lat,
      lng: this.lng,
      speed: Math.round(this.speed * 10) / 10,
      heading: Math.round(this.heading),
      timestamp: Date.now() / 1000
    };

    fetch('/api/telemetry/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(() => {});

    window.dispatchEvent(new CustomEvent('user-telemetry', { detail: payload }));
  }

  calculateDistanceKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  calculateBearing(lat1, lon1, lat2, lon2) {
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const y = Math.sin(dLon) * Math.cos(lat2 * Math.PI / 180);
    const x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180) -
              Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos(dLon);
    let brng = Math.atan2(y, x) * 180 / Math.PI;
    return (brng + 360) % 360;
  }
}
