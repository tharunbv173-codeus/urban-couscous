/**
 * GOOGLE LIVE MAP & TRAFFIC VISUALIZATION ENGINE
 * Supports:
 * 1. Instant Zero-Key Google Live Traffic Maps (Roadmap + Live Traffic, Satellite Hybrid, Terrain)
 * 2. Optional Native Google Maps JS SDK (google.maps.Map + TrafficLayer) when API key is provided
 * 3. Vehicle-type-aware GPS marker, Destination Pin, Click-to-Pick, and Route/Congestion Overlays
 */

class TrafficMapManager {
  constructor(mapElementId) {
    this.mapId = mapElementId;
    this.nativeMapId = 'google-native-map';
    this.map = null;
    this.userMarker = null;
    this.destinationMarker = null;
    this.crowdMarkers = {};
    this.segmentPolylines = {};
    this.routePolylines = {
      primary: null,
      alternative: null
    };
    this.incidentMarker = null;

    this.followVehicle = true;
    this.trafficLayerVisible = true;
    this.currentBaseLayerName = 'google-traffic';
    this.currentVehicleType = 'car';

    // Pick-on-map mode
    this.pickMode = false;
    this.pickCallback = null;

    // Tile Layers Dictionary
    this.baseLayers = {};
    this.activeBaseLayer = null;

    // Native Google Maps API state
    this.nativeGoogleMap = null;
    this.nativeTrafficLayer = null;
    this.nativeUserMarker = null;
    this.nativeDestMarker = null;
    this.nativePrimaryPoly = null;
    this.nativeAltPoly = null;
    this.nativeCrowdMarkers = {};
    this.isNativeGoogleMode = false;

    this.initMap();
    this.bindToolControls();
  }

  initMap() {
    this.map = L.map(this.mapId, {
      center: [14.22510, 76.39808],
      zoom: 14,
      zoomControl: false,
      attributionControl: false
    });

    // 1. Google Live Traffic (Roadmap + Real-Time Google Traffic)
    this.baseLayers['google-traffic'] = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=m,traffic&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: '0123',
        attribution: '&copy; Google Maps Traffic'
      }
    );

    // 2. Google Hybrid Satellite + Live Traffic
    this.baseLayers['google-satellite'] = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=y,traffic&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: '0123',
        attribution: '&copy; Google Maps Imagery'
      }
    );

    // 3. Google Terrain + Live Traffic
    this.baseLayers['google-terrain'] = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=p,traffic&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: '0123',
        attribution: '&copy; Google Maps Terrain'
      }
    );

    // 4. Google Standard Roadmap
    this.baseLayers['google-roadmap'] = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: '0123',
        attribution: '&copy; Google Maps'
      }
    );

    // 5. Dark Cyber Matter
    this.baseLayers['cyber-dark'] = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 19,
        subdomains: 'abcd',
        attribution: '&copy; CartoDB Dark'
      }
    );

    this.setBaseLayer('google-traffic');
    L.control.zoom({ position: 'bottomright' }).addTo(this.map);
    this.createUserMarker([14.228721, 76.391558], 78);

    // Click handler for Pick-on-Map Destination mode
    this.map.on('click', (e) => {
      if (this.pickMode && this.pickCallback) {
        const { lat, lng } = e.latlng;
        this.setPickMode(false);
        this.pickCallback(lat, lng);
      }
    });
  }

  /**
   * Optional Native Google Maps JS SDK activation when user supplies an API Key
   */
  activateNativeGoogleMaps(apiKey) {
    if (!apiKey) {
      this.deactivateNativeGoogleMaps();
      return;
    }

    const mountNative = () => {
      const container = document.getElementById(this.nativeMapId);
      if (!container || !window.google || !window.google.maps) return;

      container.classList.add('active');
      const center = this.userMarker ? this.userMarker.getLatLng() : { lat: 14.22510, lng: 76.39808 };

      this.nativeGoogleMap = new google.maps.Map(container, {
        center: { lat: center.lat, lng: center.lng },
        zoom: 14,
        mapTypeId: 'roadmap',
        disableDefaultUI: false,
        zoomControl: true,
        streetViewControl: false,
        fullscreenControl: false
      });

      this.nativeTrafficLayer = new google.maps.TrafficLayer();
      this.nativeTrafficLayer.setMap(this.nativeGoogleMap);

      this.nativeGoogleMap.addListener('click', (e) => {
        if (this.pickMode && this.pickCallback) {
          const lat = e.latLng.lat();
          const lng = e.latLng.lng();
          this.setPickMode(false);
          this.pickCallback(lat, lng);
        }
      });

      this.isNativeGoogleMode = true;
      const hudMapType = document.getElementById('hud-map-type');
      if (hudMapType) hudMapType.textContent = 'GOOGLE MAPS SDK (LIVE)';
      window.notifier.showToast('success', 'Google Maps SDK Active', 'Native Google Maps & Live TrafficLayer loaded');
    };

    // Handle invalid / unbilled key gracefully
    window.gm_authFailure = () => {
      window.notifier.showToast('warning', 'Google API Key Fallback', 'API key rejected by Google; using instant zero-key Google Live Traffic Map');
      this.deactivateNativeGoogleMaps();
    };

    if (window.google && window.google.maps) {
      mountNative();
      return;
    }

    const existing = document.getElementById('google-maps-sdk-script');
    if (existing) existing.remove();

    window.__onGoogleMapsReady = () => mountNative();
    const script = document.createElement('script');
    script.id = 'google-maps-sdk-script';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&callback=__onGoogleMapsReady`;
    script.onerror = () => {
      window.notifier.showToast('warning', 'Google SDK Unavailable', 'Using instant Google Live Traffic tile mode');
      this.deactivateNativeGoogleMaps();
    };
    document.head.appendChild(script);
  }

  deactivateNativeGoogleMaps() {
    this.isNativeGoogleMode = false;
    const container = document.getElementById(this.nativeMapId);
    if (container) container.classList.remove('active');
    this.setBaseLayer(this.currentBaseLayerName || 'google-traffic');
  }

  setPickMode(enabled, callback = null) {
    this.pickMode = enabled;
    this.pickCallback = callback;

    const mapEl = document.getElementById(this.mapId);
    const btnPick = document.getElementById('btn-pick-on-map');
    if (mapEl) mapEl.classList.toggle('pick-destination-mode', enabled);
    if (btnPick) btnPick.classList.toggle('active', enabled);

    if (enabled) {
      window.notifier.showToast('info', 'Pick Destination', 'Click anywhere on Google Maps to set your destination');
    }
  }

  setBaseLayer(layerName) {
    if (!this.baseLayers[layerName]) return;

    if (this.activeBaseLayer) {
      this.map.removeLayer(this.activeBaseLayer);
    }

    this.activeBaseLayer = this.baseLayers[layerName];
    this.activeBaseLayer.addTo(this.map);
    this.currentBaseLayerName = layerName;

    if (this.isNativeGoogleMode && this.nativeGoogleMap) {
      const typeMap = {
        'google-traffic': 'roadmap',
        'google-roadmap': 'roadmap',
        'google-satellite': 'hybrid',
        'google-terrain': 'terrain'
      };
      this.nativeGoogleMap.setMapTypeId(typeMap[layerName] || 'roadmap');
      if (this.nativeTrafficLayer) {
        this.nativeTrafficLayer.setMap(layerName.includes('traffic') ? this.nativeGoogleMap : null);
      }
    }

    const hudMapType = document.getElementById('hud-map-type');
    const gTrafficState = document.getElementById('google-traffic-state');

    if (hudMapType && !this.isNativeGoogleMode) {
      const displayNames = {
        'google-traffic': 'GOOGLE LIVE TRAFFIC',
        'google-satellite': 'GOOGLE SATELLITE',
        'google-terrain': 'GOOGLE TERRAIN',
        'google-roadmap': 'GOOGLE STANDARD',
        'cyber-dark': 'CYBER DARK'
      };
      hudMapType.textContent = displayNames[layerName] || layerName.toUpperCase();
    }

    const hasTraffic = layerName.includes('traffic');
    if (gTrafficState) {
      gTrafficState.textContent = hasTraffic ? 'ACTIVE' : 'OFF';
      gTrafficState.className = hasTraffic ? 'text-success' : 'text-dim';
    }

    const btnTraffic = document.getElementById('btn-toggle-google-traffic');
    if (btnTraffic) {
      btnTraffic.classList.toggle('active', hasTraffic);
    }
  }

  toggleGoogleTraffic() {
    if (this.currentBaseLayerName === 'google-traffic') {
      this.setBaseLayer('google-roadmap');
      window.notifier.showToast('info', 'Google Maps', 'Google real-time traffic overlay disabled');
    } else {
      this.setBaseLayer('google-traffic');
      window.notifier.showToast('success', 'Google Maps', 'Google real-time live traffic overlay enabled');
    }
  }

  bindToolControls() {
    const btnCenter = document.getElementById('btn-center-vehicle');
    const btnFit = document.getElementById('btn-fit-network');
    const btnTraffic = document.getElementById('btn-toggle-traffic-layer');
    const btnGoogleTraffic = document.getElementById('btn-toggle-google-traffic');
    const mapTypeSelect = document.getElementById('map-style-select');

    if (btnCenter) {
      btnCenter.addEventListener('click', () => {
        this.followVehicle = !this.followVehicle;
        btnCenter.classList.toggle('active', this.followVehicle);
        if (this.followVehicle && this.userMarker) {
          this.centerOnCoords(this.userMarker.getLatLng().lat, this.userMarker.getLatLng().lng);
        }
      });
    }

    if (btnFit) {
      btnFit.addEventListener('click', () => {
        this.followVehicle = false;
        if (btnCenter) btnCenter.classList.remove('active');
        this.fitToAllSegments();
      });
    }

    if (btnTraffic) {
      btnTraffic.addEventListener('click', () => {
        this.trafficLayerVisible = !this.trafficLayerVisible;
        btnTraffic.classList.toggle('active', this.trafficLayerVisible);
        Object.values(this.segmentPolylines).forEach(p => {
          p.setStyle({ opacity: this.trafficLayerVisible ? 0.85 : 0.15 });
        });
        window.notifier.showToast(
          'info',
          'Crowdsource Overlay',
          `Crowdsource congestion lines ${this.trafficLayerVisible ? 'visible' : 'dimmed'}`
        );
      });
    }

    if (btnGoogleTraffic) {
      btnGoogleTraffic.addEventListener('click', () => {
        this.toggleGoogleTraffic();
      });
    }

    if (mapTypeSelect) {
      mapTypeSelect.addEventListener('change', (e) => {
        this.setBaseLayer(e.target.value);
        window.notifier.showToast('info', 'Map Layer', `Switched to ${e.target.options[e.target.selectedIndex].text}`);
      });
    }

    this.map.on('dragstart', () => {
      this.followVehicle = false;
      if (btnCenter) btnCenter.classList.remove('active');
    });
  }

  _getVehicleIconClass(vehicleType) {
    const map = {
      car: 'fa-location-arrow',
      bike: 'fa-motorcycle',
      suv: 'fa-car',
      truck: 'fa-truck',
      bus: 'fa-bus',
      emergency: 'fa-truck-medical'
    };
    return map[vehicleType] || 'fa-location-arrow';
  }

  _buildUserMarkerHtml(heading, vehicleType) {
    const iconCls = this._getVehicleIconClass(vehicleType);
    const bgStyle = vehicleType === 'emergency' ? 'background:#dc2626;border-color:#fca5a5;' : '';
    // Keep directional rotation for arrow, subtle tilt/upright for vehicle icons
    const rot = iconCls === 'fa-location-arrow' ? `transform: rotate(${heading}deg);` : '';
    return `
      <div class="user-marker-container" id="user-car-marker" style="${rot}">
        <div class="user-radar-ring"></div>
        <div class="user-car-icon" style="${bgStyle}">
          <i class="fa-solid ${iconCls}"></i>
        </div>
      </div>
    `;
  }

  createUserMarker(latLng, heading) {
    const icon = L.divIcon({
      html: this._buildUserMarkerHtml(heading, this.currentVehicleType),
      className: 'custom-user-leaflet-icon',
      iconSize: [34, 34],
      iconAnchor: [17, 17]
    });

    this.userMarker = L.marker(latLng, { icon: icon, zIndexOffset: 1000 }).addTo(this.map);
  }

  setVehicleType(vehicleType) {
    this.currentVehicleType = vehicleType;
    if (this.userMarker) {
      const icon = L.divIcon({
        html: this._buildUserMarkerHtml(0, vehicleType),
        className: 'custom-user-leaflet-icon',
        iconSize: [34, 34],
        iconAnchor: [17, 17]
      });
      this.userMarker.setIcon(icon);
    }
  }

  centerOnCoords(lat, lng, zoom = null) {
    if (zoom) {
      this.map.setView([lat, lng], zoom, { animate: true });
    } else {
      this.map.panTo([lat, lng], { animate: true, duration: 0.4 });
    }
    if (this.isNativeGoogleMode && this.nativeGoogleMap) {
      this.nativeGoogleMap.panTo({ lat, lng });
      if (zoom) this.nativeGoogleMap.setZoom(zoom);
    }
  }

  updateUserPosition(lat, lng, heading) {
    if (this.userMarker) {
      this.userMarker.setLatLng([lat, lng]);
      const carEl = document.getElementById('user-car-marker');
      if (carEl && this.currentVehicleType === 'car') {
        carEl.style.transform = `rotate(${heading}deg)`;
      }
      if (this.followVehicle) {
        this.map.panTo([lat, lng], { animate: true, duration: 0.4 });
      }
    }

    if (this.isNativeGoogleMode && this.nativeGoogleMap) {
      const pos = { lat, lng };
      if (!this.nativeUserMarker) {
        this.nativeUserMarker = new google.maps.Marker({
          position: pos,
          map: this.nativeGoogleMap,
          title: 'Your Vehicle',
          icon: {
            path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
            scale: 6,
            fillColor: '#0284c7',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
            rotation: heading
          }
        });
      } else {
        this.nativeUserMarker.setPosition(pos);
        const icon = this.nativeUserMarker.getIcon();
        if (icon && typeof icon === 'object') {
          icon.rotation = heading;
          this.nativeUserMarker.setIcon(icon);
        }
      }
      if (this.followVehicle) {
        this.nativeGoogleMap.panTo(pos);
      }
    }
  }

  setDestinationMarker(lat, lng, label = 'Destination') {
    const iconHtml = `
      <div class="destination-pin-marker" title="${label}">
        <i class="fa-solid fa-flag-checkered"></i>
      </div>
    `;
    const icon = L.divIcon({
      html: iconHtml,
      className: 'custom-dest-icon',
      iconSize: [30, 30],
      iconAnchor: [15, 30]
    });

    if (this.destinationMarker) {
      this.destinationMarker.setLatLng([lat, lng]);
      this.destinationMarker.setIcon(icon);
    } else {
      this.destinationMarker = L.marker([lat, lng], { icon, zIndexOffset: 950 }).addTo(this.map);
    }
    this.destinationMarker.bindPopup(`<b>Destination</b><br/>${label}`);

    if (this.isNativeGoogleMode && this.nativeGoogleMap) {
      if (this.nativeDestMarker) {
        this.nativeDestMarker.setPosition({ lat, lng });
        this.nativeDestMarker.setTitle(label);
      } else {
        this.nativeDestMarker = new google.maps.Marker({
          position: { lat, lng },
          map: this.nativeGoogleMap,
          title: label
        });
      }
    }
  }

  clearDestinationMarker() {
    if (this.destinationMarker) {
      this.map.removeLayer(this.destinationMarker);
      this.destinationMarker = null;
    }
    if (this.nativeDestMarker) {
      this.nativeDestMarker.setMap(null);
      this.nativeDestMarker = null;
    }
  }

  clearRoadSegments() {
    Object.values(this.segmentPolylines).forEach(p => this.map.removeLayer(p));
    this.segmentPolylines = {};
  }

  renderRoadSegments(segments) {
    const incomingIds = new Set(segments.map(s => s.id));
    Object.keys(this.segmentPolylines).forEach(existingId => {
      if (!incomingIds.has(existingId)) {
        this.map.removeLayer(this.segmentPolylines[existingId]);
        delete this.segmentPolylines[existingId];
      }
    });

    segments.forEach(seg => {
      const coords = seg.coordinates;
      const color = seg.color;

      if (this.segmentPolylines[seg.id]) {
        this.segmentPolylines[seg.id].setLatLngs(coords);
        this.segmentPolylines[seg.id].setStyle({
          color: color,
          opacity: this.trafficLayerVisible ? 0.85 : 0.15
        });
      } else {
        const polyline = L.polyline(coords, {
          color: color,
          weight: 8,
          opacity: this.trafficLayerVisible ? 0.85 : 0.15,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(this.map);

        polyline.bindPopup(`
          <div style="font-family: Inter, sans-serif; font-size: 12px; color: #111; min-width: 170px;">
            <div style="font-weight: 700; font-size: 13px; margin-bottom: 4px;">${seg.name}</div>
            <div>Current Speed: <b style="color: ${color}; font-size: 14px;">${seg.current_speed} km/h</b></div>
            <div>Baseline: ${seg.baseline_speed} km/h (Limit: ${seg.speed_limit} km/h)</div>
            <div>Condition: <b style="color: ${color};">${seg.status}</b></div>
            <div>Active Vehicles: <b>${seg.vehicle_count}</b></div>
          </div>
        `);

        this.segmentPolylines[seg.id] = polyline;
      }
    });
  }

  updateCrowdMarkers(vehicles) {
    const activeIds = new Set();

    vehicles.forEach(v => {
      activeIds.add(v.id);
      const latLng = [v.lat, v.lng];

      let markerClass = 'crowd-marker-fast';
      if (v.speed < 15) markerClass = 'crowd-marker-jam';
      else if (v.speed < 40) markerClass = 'crowd-marker-slow';

      const iconHtml = `
        <div class="crowd-vehicle-marker ${markerClass}" title="${v.id}: ${Math.round(v.speed)} km/h">
          <i class="fa-solid fa-car"></i>
        </div>
      `;

      const icon = L.divIcon({
        html: iconHtml,
        className: 'custom-crowd-icon',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });

      if (this.crowdMarkers[v.id]) {
        this.crowdMarkers[v.id].setLatLng(latLng);
        this.crowdMarkers[v.id].setIcon(icon);
      } else {
        const marker = L.marker(latLng, { icon: icon }).addTo(this.map);
        marker.bindTooltip(`<b>${v.id}</b><br/>Speed: ${Math.round(v.speed)} km/h`, {
          direction: 'top',
          offset: [0, -8],
          className: 'leaflet-dark-tooltip'
        });
        this.crowdMarkers[v.id] = marker;
      }
    });

    Object.keys(this.crowdMarkers).forEach(id => {
      if (!activeIds.has(id)) {
        this.map.removeLayer(this.crowdMarkers[id]);
        delete this.crowdMarkers[id];
      }
    });
  }

  renderRoutes(routeData, activeRouteType = 'primary') {
    if (routeData.primary && routeData.primary.coordinates) {
      const pColor = routeData.primary.has_congestion ? '#ef4444' : '#0284c7';
      const pWeight = activeRouteType === 'primary' ? 7 : 4;
      const pOpacity = activeRouteType === 'primary' ? 0.95 : 0.4;

      if (this.routePolylines.primary) {
        this.routePolylines.primary.setLatLngs(routeData.primary.coordinates);
        this.routePolylines.primary.setStyle({ color: pColor, weight: pWeight, opacity: pOpacity });
      } else {
        this.routePolylines.primary = L.polyline(routeData.primary.coordinates, {
          color: pColor,
          weight: pWeight,
          opacity: pOpacity
        }).addTo(this.map);
      }

      if (this.isNativeGoogleMode && this.nativeGoogleMap) {
        const path = routeData.primary.coordinates.map(c => ({ lat: c[0], lng: c[1] }));
        if (this.nativePrimaryPoly) this.nativePrimaryPoly.setMap(null);
        this.nativePrimaryPoly = new google.maps.Polyline({
          path,
          strokeColor: pColor,
          strokeOpacity: pOpacity,
          strokeWeight: pWeight,
          map: this.nativeGoogleMap
        });
      }
    }

    if (routeData.alternative && routeData.alternative.coordinates) {
      const aColor = '#8b5cf6';
      const aWeight = activeRouteType === 'alternative' ? 7 : 4;
      const aOpacity = activeRouteType === 'alternative' ? 0.95 : 0.55;
      const dashArray = activeRouteType === 'alternative' ? null : '6, 8';

      if (this.routePolylines.alternative) {
        this.routePolylines.alternative.setLatLngs(routeData.alternative.coordinates);
        this.routePolylines.alternative.setStyle({
          color: aColor,
          weight: aWeight,
          opacity: aOpacity,
          dashArray: dashArray
        });
      } else {
        this.routePolylines.alternative = L.polyline(routeData.alternative.coordinates, {
          color: aColor,
          weight: aWeight,
          opacity: aOpacity,
          dashArray: dashArray
        }).addTo(this.map);
      }

      if (this.isNativeGoogleMode && this.nativeGoogleMap) {
        const path = routeData.alternative.coordinates.map(c => ({ lat: c[0], lng: c[1] }));
        if (this.nativeAltPoly) this.nativeAltPoly.setMap(null);
        this.nativeAltPoly = new google.maps.Polyline({
          path,
          strokeColor: aColor,
          strokeOpacity: aOpacity,
          strokeWeight: aWeight,
          map: this.nativeGoogleMap
        });
      }
    }
  }

  fitToRoute(coords) {
    if (!coords || coords.length === 0) return;
    this.followVehicle = false;
    const btnCenter = document.getElementById('btn-center-vehicle');
    if (btnCenter) btnCenter.classList.remove('active');

    this.map.fitBounds(L.latLngBounds(coords), { padding: [90, 60] });
    if (this.isNativeGoogleMode && this.nativeGoogleMap) {
      const bounds = new google.maps.LatLngBounds();
      coords.forEach(c => bounds.extend({ lat: c[0], lng: c[1] }));
      this.nativeGoogleMap.fitBounds(bounds);
    }
  }

  showIncidentMarker(lat, lng, description) {
    if (this.incidentMarker) {
      this.incidentMarker.setLatLng([lat, lng]);
    } else {
      const icon = L.divIcon({
        html: `
          <div style="width: 32px; height: 32px; background: #ef4444; border: 2px solid #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 15px; box-shadow: 0 0 18px #ef4444; animation: pulseIcon 1.2s infinite;">
            <i class="fa-solid fa-triangle-exclamation"></i>
          </div>
        `,
        className: 'incident-icon',
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      this.incidentMarker = L.marker([lat, lng], { icon: icon, zIndexOffset: 900 }).addTo(this.map);
      this.incidentMarker.bindPopup(`<b>CONGESTION BOTTLENECK</b><br/>${description}`);
    }
  }

  clearIncidentMarker() {
    if (this.incidentMarker) {
      this.map.removeLayer(this.incidentMarker);
      this.incidentMarker = null;
    }
  }

  fitToAllSegments() {
    const latLngs = [];
    Object.values(this.segmentPolylines).forEach(p => {
      latLngs.push(...p.getLatLngs());
    });
    if (latLngs.length > 0) {
      this.map.fitBounds(L.latLngBounds(latLngs), { padding: [90, 50] });
    }
  }
}
