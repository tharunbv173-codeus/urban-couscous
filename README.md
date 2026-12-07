# SMART ROAD FLOW ANALYSIS
## Road Crowd Detector: A GPS-Based Real-Time Traffic Congestion Detection and Alternative Route Recommendation System

A modern, full-stack, real-time web application integrating **Google Live Maps & Traffic** with crowd sourced vehicle speed monitoring, automated congestion detection, dynamic alternative routing, and audio-visual driver notification.

---

## 1. System Overview

Urban congestion causes fuel wastage, extended travel delays, and carbon emissions. Traditional maps often suffer from delayed awareness of emerging bottlenecks. **Road Crowd Detector** tackles this through:
- **Google Live Map & Real-Time Traffic Integration**: Authentic Google Maps vector basemaps with real-time Google live traffic flow lines (Green, Yellow, Orange, Red, Dark Red).
- **Multi-Basemap Switching**: Instantly switch between **Google Live Traffic**, **Google Satellite Hybrid + Traffic**, **Google Topographic Terrain**, and **Dark Mode**.
- **Crowdsourced Telemetry**: Continuous ingestion of GPS coordinates, speed, and heading from participating vehicles.
- **Harmonic Speed Analysis**: Road segmentation with sliding-window average speed calculations compared against free-flow baselines.
- **Congestion Heuristics**: Multi-vehicle consensus detection of sudden and sustained speed drops.
- **Dynamic Route Optimization**: Continuous travel-time evaluation ($T = \sum \frac{d}{v}$) comparing primary vs. bypass routes.
- **Intelligent Rerouting Alerts**: In-cockpit voice announcements (Web Speech API), audio warning chimes (Web Audio API), and 1-click rerouting.

---

## 2. 8 System Modules Implementation

| # | Module Name | Implementation File(s) | Description |
|---|-------------|------------------------|-------------|
| **1** | **User Interface** | `static/index.html`, `static/css/style.css` | Cyber-dark responsive HUD featuring Driver Cockpit, Traffic Operations Center, and Analytics views with Google Maps integration. |
| **2** | **GPS Tracking** | `static/js/gps.js` | Dual-mode tracking: high-accuracy HTML5 Geolocation API (`watchPosition`) + urban corridor simulation drive engine. |
| **3** | **Speedometer** | `static/js/speedometer.js` | 60 FPS HTML5 Canvas gauge with animated damped needle, dynamic color zones (Green/Yellow/Orange/Red), digital readout, and KM/H / MPH toggle. |
| **4** | **Speed Data Collection** | `server.py`, `static/js/gps.js` | Privacy-preserved telemetry ingestion API (`/api/telemetry/report`) with 20+ simulated background crowd vehicles. |
| **5** | **Traffic Analysis** | `server.py`, `static/js/analysis.js` | Road segment clustering, sliding-window average speed computation, baseline ratio, and variance calculation. |
| **6** | **Congestion Detection** | `server.py`, `static/js/analysis.js` | Algorithmic detection of sustained speed reduction across multiple vehicles ($\ge 3$ vehicles, $> 50\%$ drop). |
| **7** | **Route Recommendation** | `server.py`, `static/js/router.js` | Real-time ETA comparison between primary arterial and bypass corridors, calculating exact minutes saved. |
| **8** | **Notification System** | `static/js/notify.js` | Web Audio synthesizer (alert chimes), Web Speech API (voice prompts), and slide-down interactive reroute banners. |

---

## 3. Google Live Map Features

1. **Google Real-Time Live Traffic Layer**:
   - Directly displays Google's authentic real-time traffic condition colors:
     - 🟢 **Fast / Free Flow** (> 50 km/h)
     - 🟡 **Moderate Slowdown** (30 - 50 km/h)
     - 🟠 **Heavy Congestion** (15 - 30 km/h)
     - 🔴 **Gridlock / Stopped Traffic** (< 15 km/h)
2. **Interactive Map Style Switcher**:
   - `🗺️ Google Live Traffic`: Official Google roadmap with live traffic overlay.
   - `🛰️ Google Satellite`: High-resolution satellite imagery with live traffic lines.
   - `⛰️ Google Terrain`: Topographic relief map with live traffic lines.
   - `📍 Google Standard`: Clean standard Google Maps without traffic overlay.
   - `🌙 Dark Mode`: Custom high-contrast cyber dark map.
3. **Google Live Traffic Toggle**:
   - Dedicated Google toggle button on the map viewport controls (`<i class="fa-brands fa-google"></i>`) allows toggling Google live traffic on and off with 1 click.
4. **Crowdsource + Google Maps Fusion**:
   - The application projects your live vehicle marker, crowd vehicles, and calculated congestion segments directly on top of Google Maps.
5. **Google Maps Platform Settings Modal**:
   - Click the **Google Live Map** pill in the top header or the gear icon on the map to open settings.
   - Works immediately out-of-the-box with zero API key required, with optional custom API Key input for extended Google Cloud Platform quotas.

---

## 4. Quick Start & Execution

### Prerequisites
- Python 3.8+ (uses Python standard library, zero pip installations required).
- Any modern web browser (Chrome, Safari, Firefox, Edge).

### Running the Application

# Download files from the below Link:
'''
https://github.com/tharunbv173-codeus/urban-couscous.git
'''

From the project directory:
```bash
./start.sh
```
Or directly:
```bash
python3 server.py
```

Then open your browser and navigate to:
```
http://127.0.0.1:8000
```

---

## 5. How to Test & Demonstrate the System

1. **Observe Google Live Map**:
   - When the page loads, the map automatically renders **Google Live Traffic Map**.
   - Notice the green, yellow, and red live traffic lines rendered on urban arteries.
   - Use the dropdown in the top-left of the map to switch between **Google Live Traffic**, **Google Satellite**, and **Google Terrain**.

2. **Toggle Google Traffic Layer**:
   - Click the **Google button** on the map controls to toggle the live Google traffic layer on or off.

3. **Start the Drive**:
   - In the **Driver Cockpit** panel (left side), click **"Start Drive"**.
   - Watch the animated **Speedometer** accelerate to cruising speed (65 km/h).
   - Watch your vehicle advance along the **Metropolitan Grand Expressway** over Google Maps.

4. **Inject a Bottleneck / Congestion Event**:
   - In the **Congestion Detection Test Lab** box, click **"Inject Bottleneck / Jam"**.
   - Notice the crowdsourced vehicles on **Central Commercial Avenue** drop speed to ~8 km/h.
   - The road segment on Google Maps glows **Red (Gridlock)**.

5. **Observe Automated Congestion Detection**:
   - The Traffic Analysis Engine detects the speed reduction across multiple reporting nodes.
   - The notification system triggers an audible warning chime and announces:
     > *"Attention: Congestion detected on Central Commercial Avenue. Faster alternative route available via Outer Bypass saving 30 minutes."*

6. **Accept Alternative Route**:
   - A recommendation banner appears at the top: **"Alternative Route Recommended: Outer Bypass Highway (-30 MINS)"**.
   - Click **"Accept Reroute"**.
   - The navigation path on Google Maps dynamically switches to the bypass corridor.
