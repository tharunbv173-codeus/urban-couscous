/**
 * MODULE 7: ROUTE RECOMMENDATION & DYNAMIC REROUTING ENGINE
 * Evaluates primary and alternative corridors using real-time crowdsourced speeds,
 * calculates ETAs and delay penalties, and presents seamless one-click rerouting.
 */

class RouteRecommender {
  constructor() {
    this.routesData = null;
    this.activeRouteType = 'primary'; // 'primary' or 'alternative'
    this.activeRecommendation = null;
    this.lastAlertTime = 0;

    this.onRouteChanged = null; // callback

    this.bindControls();
  }

  bindControls() {
    const btnAccept = document.getElementById('btn-accept-reroute');
    const btnDismiss = document.getElementById('btn-dismiss-alert');
    const optPrimary = document.getElementById('route-opt-primary');
    const optAlt = document.getElementById('route-opt-alternative');

    if (btnAccept) {
      btnAccept.addEventListener('click', () => {
        this.selectRoute('alternative');
        this.hideAlertBanner();
        window.notifier.playRerouteChime();
        const altName = (this.routesData && this.routesData.alternative) ? this.routesData.alternative.name : 'Alternative Bypass Route';
        window.notifier.speak(`Rerouting applied. Faster route via ${altName} active.`, true);
        window.notifier.showToast('success', 'Reroute Accepted', `Navigation updated to ${altName}`);
      });
    }

    if (btnDismiss) {
      btnDismiss.addEventListener('click', () => {
        this.hideAlertBanner();
      });
    }

    if (optPrimary) {
      optPrimary.addEventListener('click', () => {
        this.selectRoute('primary');
      });
    }

    if (optAlt) {
      optAlt.addEventListener('click', () => {
        this.selectRoute('alternative');
      });
    }
  }

  selectRoute(type) {
    this.activeRouteType = type;

    const optPrimary = document.getElementById('route-opt-primary');
    const optAlt = document.getElementById('route-opt-alternative');
    const badge = document.getElementById('route-active-badge');

    if (type === 'primary') {
      if (optPrimary) optPrimary.classList.add('active');
      if (optAlt) optAlt.classList.remove('active');
      if (badge) badge.textContent = 'Primary Active';
    } else {
      if (optAlt) optAlt.classList.add('active');
      if (optPrimary) optPrimary.classList.remove('active');
      if (badge) badge.textContent = 'Alternative Active';
    }

    if (this.onRouteChanged && this.routesData) {
      const selected = type === 'primary' ? this.routesData.primary : this.routesData.alternative;
      this.onRouteChanged(type, selected);
    }
  }

  async fetchRoutes() {
    try {
      const res = await fetch('/api/routes');
      const data = await res.json();
      this.routesData = data;
      this.updateUI(data);
      this.checkRecommendation(data.recommendation);
      return data;
    } catch (e) {
      console.warn("Routes fetch error:", e);
      return null;
    }
  }

  updateUI(data) {
    if (!data) return;

    // 1. Primary Route Info
    const pName = document.getElementById('primary-route-name');
    const pDist = document.getElementById('primary-dist-display');
    const pEta = document.getElementById('primary-eta-display');
    const pStatus = document.getElementById('primary-status-label');
    const driverEta = document.getElementById('driver-eta-time');
    const driverDist = document.getElementById('driver-eta-dist');

    if (pName && data.primary.name) pName.textContent = data.primary.name;
    if (pDist) pDist.innerHTML = `<i class="fa-solid fa-road"></i> ${data.primary.distance_km} km`;
    if (pEta) pEta.textContent = `${data.primary.eta_min} min`;
    if (pStatus) {
      if (data.primary.has_congestion) {
        pStatus.className = 'text-danger';
        pStatus.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Heavy Traffic`;
      } else {
        pStatus.className = 'text-success';
        pStatus.innerHTML = `<i class="fa-solid fa-circle-check"></i> Free Flowing`;
      }
    }

    // 2. Alternative Route Info
    const aName = document.getElementById('alt-route-name');
    const aDist = document.getElementById('alt-dist-display');
    const aEta = document.getElementById('alt-eta-display');
    const aStatus = document.getElementById('alt-status-label');
    if (aName && data.alternative.name) aName.textContent = data.alternative.name;
    if (aDist) aDist.innerHTML = `<i class="fa-solid fa-road"></i> ${data.alternative.distance_km} km`;
    if (aEta) aEta.textContent = `${data.alternative.eta_min} min`;
    if (aStatus) {
      if (data.recommendation && data.recommendation.time_saved_min > 0) {
        aStatus.className = 'text-success';
        aStatus.innerHTML = `<i class="fa-solid fa-bolt"></i> Saves ${data.recommendation.time_saved_min} mins!`;
      } else {
        aStatus.className = 'text-info';
        aStatus.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Clear Bypass`;
      }
    }

    // Update active driver display
    const activeRoute = this.activeRouteType === 'primary' ? data.primary : data.alternative;
    if (driverEta) driverEta.textContent = `${activeRoute.eta_min} min`;
    if (driverDist) driverDist.textContent = `${activeRoute.distance_km} km`;
  }

  checkRecommendation(rec) {
    if (!rec || !rec.active) {
      if (this.activeRecommendation) {
        this.hideAlertBanner();
        this.activeRecommendation = null;
      }
      return;
    }

    // If currently on primary route and alternative is significantly faster
    if (this.activeRouteType === 'primary' && rec.time_saved_min >= 2.5) {
      this.activeRecommendation = rec;
      this.showAlertBanner(rec);

      const now = Date.now();
      // Alert sound & voice if not alerted in the last 15 seconds
      if (now - this.lastAlertTime > 15000) {
        this.lastAlertTime = now;
        window.notifier.playWarningChime();
        window.notifier.speak(
          `Attention: Congestion detected on ${rec.bottleneck_segment}. A faster alternative route is available saving ${Math.round(rec.time_saved_min)} minutes.`
        );
      }
    } else {
      this.hideAlertBanner();
    }
  }

  showAlertBanner(rec) {
    const banner = document.getElementById('reroute-alert-banner');
    const title = document.getElementById('alert-title-text');
    const desc = document.getElementById('alert-desc-text');
    const altName = document.getElementById('alert-alt-name');
    const timeSaved = document.getElementById('alert-time-saved');

    if (banner) banner.classList.add('visible');
    if (title) title.textContent = `Congestion Ahead: ${rec.bottleneck_segment}`;
    if (desc) desc.textContent = rec.reason;
    if (altName) altName.textContent = rec.recommended_route;
    if (timeSaved) timeSaved.textContent = `-${Math.round(rec.time_saved_min)} MINS`;
  }

  hideAlertBanner() {
    const banner = document.getElementById('reroute-alert-banner');
    if (banner) banner.classList.remove('visible');
  }
}
