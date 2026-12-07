#!/usr/bin/env python3
"""
Road Crowd Detector: Backend Traffic Analysis & Telemetry Server
Smart Road Flow Analysis - GPS-Based Real-Time Traffic Congestion Detection & Rerouting
"""

import http.server
import socketserver
import json
import sqlite3
import os
import sys
import time
import math
import random
import threading
from urllib.parse import urlparse, parse_qs

PORT = 8000
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
DB_PATH = os.path.join(BASE_DIR, "data", "traffic.db")

os.makedirs(os.path.join(BASE_DIR, "data"), exist_ok=True)
os.makedirs(STATIC_DIR, exist_ok=True)

VEHICLE_PROFILES = {
    "car": {"label": "Car / Sedan", "speed_factor": 1.0, "congestion_penalty": 1.0, "default_limit": 70.0},
    "bike": {"label": "Two-Wheeler / Bike", "speed_factor": 0.95, "congestion_penalty": 0.75, "default_limit": 60.0},
    "suv": {"label": "SUV / Crossover", "speed_factor": 1.02, "congestion_penalty": 1.05, "default_limit": 75.0},
    "truck": {"label": "Heavy Truck", "speed_factor": 0.72, "congestion_penalty": 1.35, "default_limit": 55.0},
    "bus": {"label": "Transit Bus", "speed_factor": 0.78, "congestion_penalty": 1.25, "default_limit": 60.0},
    "emergency": {"label": "Emergency Vehicle", "speed_factor": 1.25, "congestion_penalty": 0.55, "default_limit": 90.0},
}


# -------------------------------------------------------------
# Database Initialization
# -------------------------------------------------------------
def init_db():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS road_segments (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            baseline_speed REAL NOT NULL,
            length_km REAL NOT NULL,
            speed_limit REAL NOT NULL,
            coordinates TEXT NOT NULL
        )
    ''')

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS vehicle_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            vehicle_id TEXT NOT NULL,
            segment_id TEXT NOT NULL,
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            speed REAL NOT NULL,
            heading REAL NOT NULL,
            timestamp REAL NOT NULL
        )
    ''')

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS congestion_incidents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            segment_id TEXT NOT NULL,
            severity TEXT NOT NULL,
            avg_speed REAL NOT NULL,
            baseline_speed REAL NOT NULL,
            vehicle_count INTEGER NOT NULL,
            description TEXT,
            status TEXT NOT NULL,
            created_at REAL NOT NULL,
            resolved_at REAL
        )
    ''')

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS route_recommendations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            primary_route_name TEXT NOT NULL,
            alt_route_name TEXT NOT NULL,
            primary_eta_min REAL NOT NULL,
            alt_eta_min REAL NOT NULL,
            time_saved_min REAL NOT NULL,
            reason TEXT NOT NULL,
            timestamp REAL NOT NULL
        )
    ''')

    default_segments = [
        ("SEG_METRO_CORRIDOR", "Fort Road – Gandhi Circle", 60.0, 1.8, 60.0, json.dumps([
            [14.228721, 76.391558], [14.22651, 76.39596], [14.22510, 76.39808], [14.22337, 76.39850]
        ])),
        ("SEG_CENTRAL_AVE", "B.D. Road (City Commercial Center)", 40.0, 1.4, 45.0, json.dumps([
            [14.22337, 76.39850], [14.22498, 76.39934], [14.22590, 76.39941], [14.22654, 76.40190], [14.22611, 76.40737]
        ])),
        ("SEG_DOWNTOWN_HUB", "Challakere Road (NH-150A)", 50.0, 1.6, 60.0, json.dumps([
            [14.22611, 76.40737], [14.22879, 76.40846], [14.23096, 76.40984], [14.23498, 76.41104], [14.24001, 76.41353], [14.24213, 76.41603]
        ])),
        ("SEG_OUTER_RING_N", "Chitradurga Western Bypass (NH-48)", 75.0, 6.2, 80.0, json.dumps([
            [14.228721, 76.391558], [14.22940, 76.37961], [14.22762, 76.37177], [14.23380, 76.37378], [14.23818, 76.37895]
        ])),
        ("SEG_RIVERSIDE_PKWY", "NH-48 – Challakere Ring Link", 70.0, 5.2, 80.0, json.dumps([
            [14.23818, 76.37895], [14.23642, 76.38365], [14.23558, 76.40687], [14.23377, 76.41068], [14.24213, 76.41603]
        ])),
        ("SEG_SOUTHERN_LINK", "Holalkere – Hiriyur NH-48 Connector", 65.0, 4.8, 70.0, json.dumps([
            [14.228721, 76.391558], [14.22039, 76.39959], [14.21782, 76.41596], [14.22611, 76.40737]
        ]))
    ]

    for seg in default_segments:
        cursor.execute('''
            INSERT OR REPLACE INTO road_segments (id, name, baseline_speed, length_km, speed_limit, coordinates)
            VALUES (?, ?, ?, ?, ?, ?)
        ''', seg)

    conn.commit()
    conn.close()


init_db()


# -------------------------------------------------------------
# In-Memory Real-Time Traffic Analysis Engine
# -------------------------------------------------------------
class TrafficAnalysisEngine:
    def __init__(self):
        self.lock = threading.Lock()
        self.active_reports = []
        self.simulated_incidents = {}
        self.simulated_vehicles = []
        self.custom_segments = None  # list of segment dicts when user searches a destination
        self.custom_route_meta = None
        self.vehicle_type = "car"
        self.self_lat = 14.228721
        self.self_lng = 76.391558
        self.center_lat = 14.228721
        self.center_lng = 76.391558
        self.stats = {
            "total_reports_ingested": 0,
            "congestions_detected": 0,
            "reroutes_recommended": 0
        }
        self._load_default_segments_cache()
        self._init_simulation()

    def _load_default_segments_cache(self):
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        cursor.execute("SELECT id, name, baseline_speed, length_km, speed_limit, coordinates FROM road_segments")
        rows = cursor.fetchall()
        conn.close()
        self.default_segments = [
            {
                "id": r[0],
                "name": r[1],
                "baseline_speed": r[2],
                "length_km": r[3],
                "speed_limit": r[4],
                "coordinates": json.loads(r[5]),
            }
            for r in rows
        ]

    def _active_segment_defs(self):
        return self.custom_segments if self.custom_segments else self.default_segments

    def _init_simulation(self):
        seg_defs = self._active_segment_defs()
        vehicle_types = ["Car", "Bike", "SUV", "Taxi", "Van", "Bus"]
        self.simulated_vehicles = []
        for i in range(1, 25):
            seg = random.choice(seg_defs)
            coords = seg["coordinates"]
            pt = random.choice(coords) if coords else [self.center_lat, self.center_lng]
            v_type = random.choice(vehicle_types)
            v_id = f"CROWD-{v_type[:2].upper()}-{100 + i}"
            base_spd = seg["baseline_speed"]
            spd = max(15.0, base_spd + random.uniform(-10, 8))
            self.simulated_vehicles.append({
                "id": v_id,
                "type": v_type,
                "segment_id": seg["id"],
                "progress": random.uniform(0.05, 0.95),
                "speed": spd,
                "heading": random.choice([45.0, 90.0, 120.0]),
                "lat": pt[0] + random.uniform(-0.002, 0.002),
                "lng": pt[1] + random.uniform(-0.002, 0.002),
                "status": "normal"
            })

    def set_vehicle_type(self, v_type):
        with self.lock:
            if v_type in VEHICLE_PROFILES:
                self.vehicle_type = v_type

    def relocate_simulation(self, lat, lng):
        with self.lock:
            self.self_lat = float(lat)
            self.self_lng = float(lng)
            self.center_lat = float(lat)
            self.center_lng = float(lng)
            if not self.custom_segments:
                # Re-anchor default corridor segments around user's real GPS location
                dlat = self.center_lat - 14.228721
                dlng = self.center_lng - 76.391558
                shifted = []
                for seg in self.default_segments:
                    shifted.append({
                        **seg,
                        "coordinates": [[round(p[0] + dlat, 6), round(p[1] + dlng, 6)] for p in seg["coordinates"]]
                    })
                self.default_segments = shifted
            self._respawn_crowd_on_active_segments()

    def set_custom_route(self, payload):
        with self.lock:
            self.simulated_incidents.clear()
            v_type = payload.get("vehicle_type")
            if v_type in VEHICLE_PROFILES:
                self.vehicle_type = v_type

            primary_segs = payload.get("primary_segments", [])
            alt_segs = payload.get("alternative_segments", [])
            combined = primary_segs + alt_segs
            if combined:
                self.custom_segments = combined
                self.custom_route_meta = {
                    "origin_name": payload.get("origin_name", "Current Location"),
                    "destination_name": payload.get("destination_name", "Destination"),
                    "destination": payload.get("destination"),
                    "primary_ids": [s["id"] for s in primary_segs],
                    "primary_name": payload.get("primary_name", "Primary Route"),
                    "alt_ids": [s["id"] for s in alt_segs],
                    "alt_name": payload.get("alt_name", "Alternative Bypass Route"),
                }
                self._respawn_crowd_on_active_segments()

    def reset_custom_route(self):
        with self.lock:
            self.custom_segments = None
            self.custom_route_meta = None
            self.simulated_incidents.clear()
            self._respawn_crowd_on_active_segments()

    def _respawn_crowd_on_active_segments(self):
        seg_defs = self._active_segment_defs()
        for v in self.simulated_vehicles:
            seg = random.choice(seg_defs)
            v["segment_id"] = seg["id"]
            coords = seg["coordinates"]
            if coords:
                idx = random.randint(0, len(coords) - 1)
                v["lat"] = coords[idx][0] + random.uniform(-0.0008, 0.0008)
                v["lng"] = coords[idx][1] + random.uniform(-0.0008, 0.0008)
            v["speed"] = max(18.0, seg["baseline_speed"] + random.uniform(-8, 6))

    def ingest_report(self, report):
        with self.lock:
            report["timestamp"] = report.get("timestamp", time.time())
            self.active_reports.append(report)
            self.stats["total_reports_ingested"] += 1
            if report.get("vehicle_type") in VEHICLE_PROFILES:
                self.vehicle_type = report["vehicle_type"]
            if report.get("lat") is not None and report.get("lng") is not None:
                self.self_lat = float(report["lat"])
                self.self_lng = float(report["lng"])
            cutoff = time.time() - 90
            self.active_reports = [r for r in self.active_reports if r["timestamp"] >= cutoff]

    def set_incident(self, segment_id, incident_type, speed_factor=0.15):
        with self.lock:
            if not segment_id:
                # Default to middle segment of active primary route
                if self.custom_route_meta and self.custom_route_meta["primary_ids"]:
                    p_ids = self.custom_route_meta["primary_ids"]
                    segment_id = p_ids[min(1, len(p_ids) - 1)]
                else:
                    segment_id = "SEG_CENTRAL_AVE"

            if incident_type == "clear":
                if segment_id in self.simulated_incidents:
                    del self.simulated_incidents[segment_id]
            else:
                self.simulated_incidents[segment_id] = {
                    "type": incident_type,
                    "speed_factor": speed_factor,
                    "created_at": time.time(),
                    "description": f"{incident_type.replace('_', ' ').title()} reported on segment"
                }
            return segment_id

    def clear_all_incidents(self):
        with self.lock:
            self.simulated_incidents.clear()

    def get_segment_status(self):
        with self.lock:
            seg_defs = self._active_segment_defs()
            profile = VEHICLE_PROFILES.get(self.vehicle_type, VEHICLE_PROFILES["car"])
            results = []
            now = time.time()
            cutoff = now - 60

            for seg in seg_defs:
                seg_id = seg["id"]
                name = seg["name"]
                baseline_speed = float(seg["baseline_speed"])
                length_km = float(seg["length_km"])
                speed_limit = float(seg["speed_limit"])
                coords = seg["coordinates"]

                recent = [r for r in self.active_reports if r.get("segment_id") == seg_id and r["timestamp"] >= cutoff]
                incident = self.simulated_incidents.get(seg_id)

                if incident:
                    target_spd = baseline_speed * incident["speed_factor"]
                    avg_speed = max(4.0, target_spd + random.uniform(-1.5, 1.5))
                    sample_count = max(len(recent), 6)
                elif recent:
                    speeds = [r["speed"] for r in recent]
                    avg_speed = sum(speeds) / len(speeds)
                    sample_count = len(recent)
                else:
                    avg_speed = baseline_speed + random.uniform(-3, 3)
                    sample_count = 3

                speed_ratio = avg_speed / max(baseline_speed, 1.0)
                drop_pct = max(0.0, (1.0 - speed_ratio) * 100.0)

                if avg_speed < 12.0 or drop_pct >= 75.0:
                    status = "GRIDLOCK"
                    severity = "severe"
                    color = "#ef4444"
                elif avg_speed < 25.0 or drop_pct >= 50.0:
                    status = "HEAVY CONGESTION"
                    severity = "heavy"
                    color = "#f97316"
                elif avg_speed < 40.0 or drop_pct >= 25.0:
                    status = "MODERATE SLOWDOWN"
                    severity = "moderate"
                    color = "#eab308"
                else:
                    status = "FREE FLOW"
                    severity = "normal"
                    color = "#22c55e"

                # Adjust effective travel speed by vehicle profile & congestion penalty
                effective_speed = avg_speed * profile["speed_factor"]
                if severity in ("heavy", "severe"):
                    effective_speed = max(4.0, effective_speed / profile["congestion_penalty"])

                travel_time_min = (length_km / max(effective_speed, 3.0)) * 60.0

                mid_idx = len(coords) // 2 if coords else 0
                midpoint = coords[mid_idx] if coords else [self.center_lat, self.center_lng]

                results.append({
                    "id": seg_id,
                    "name": name,
                    "baseline_speed": round(baseline_speed, 1),
                    "speed_limit": round(speed_limit, 1),
                    "current_speed": round(avg_speed, 1),
                    "length_km": round(length_km, 2),
                    "vehicle_count": sample_count,
                    "speed_drop_pct": round(drop_pct, 1),
                    "status": status,
                    "severity": severity,
                    "color": color,
                    "travel_time_min": round(travel_time_min, 1),
                    "incident": incident,
                    "midpoint": midpoint,
                    "coordinates": coords
                })

            return results

    def compute_routes(self):
        segments_list = self.get_segment_status()
        segments_map = {s["id"]: s for s in segments_list}

        if self.custom_route_meta:
            primary_segs = self.custom_route_meta["primary_ids"]
            alt_segs = self.custom_route_meta["alt_ids"]
            primary_name = self.custom_route_meta["primary_name"]
            alt_name = self.custom_route_meta["alt_name"]
        else:
            primary_segs = ["SEG_METRO_CORRIDOR", "SEG_CENTRAL_AVE", "SEG_DOWNTOWN_HUB"]
            alt_segs = ["SEG_OUTER_RING_N", "SEG_RIVERSIDE_PKWY"]
            primary_name = "Primary Route (B.D. Road – Challakere Rd)"
            alt_name = "Alternative Route (NH-48 Chitradurga Bypass)"

        p_dist = sum(segments_map[sid]["length_km"] for sid in primary_segs if sid in segments_map)
        p_time = sum(segments_map[sid]["travel_time_min"] for sid in primary_segs if sid in segments_map)
        p_congested = [segments_map[sid] for sid in primary_segs if sid in segments_map and segments_map[sid]["severity"] in ("heavy", "severe")]
        p_congested_names = [s["name"] for s in p_congested]

        a_dist = sum(segments_map[sid]["length_km"] for sid in alt_segs if sid in segments_map)
        a_time = sum(segments_map[sid]["travel_time_min"] for sid in alt_segs if sid in segments_map)

        time_saved = round(p_time - a_time, 1)
        should_reroute = len(p_congested) > 0 and time_saved > 0

        p_coords = []
        for sid in primary_segs:
            if sid in segments_map:
                p_coords.extend(segments_map[sid]["coordinates"])

        a_coords = []
        for sid in alt_segs:
            if sid in segments_map:
                a_coords.extend(segments_map[sid]["coordinates"])

        incident_point = p_congested[0]["midpoint"] if p_congested else None

        recommendation = None
        if should_reroute:
            congested_label = ", ".join(p_congested_names) if p_congested_names else "Primary Corridor"
            recommendation = {
                "active": True,
                "recommended_route": alt_name,
                "time_saved_min": time_saved,
                "current_eta_min": round(p_time, 1),
                "alt_eta_min": round(a_time, 1),
                "bottleneck_segment": congested_label,
                "incident_point": incident_point,
                "reason": f"Heavy congestion detected on {congested_label}. Average speeds under 15 km/h. Switching to {alt_name} saves {time_saved} mins."
            }

        return {
            "vehicle_type": self.vehicle_type,
            "is_custom_route": bool(self.custom_route_meta),
            "destination_name": self.custom_route_meta["destination_name"] if self.custom_route_meta else None,
            "primary": {
                "name": primary_name,
                "distance_km": round(p_dist, 1),
                "eta_min": round(p_time, 1),
                "segments": primary_segs,
                "coordinates": p_coords,
                "has_congestion": len(p_congested) > 0,
                "congested_segments": p_congested_names
            },
            "alternative": {
                "name": alt_name,
                "distance_km": round(a_dist, 1),
                "eta_min": round(a_time, 1),
                "segments": alt_segs,
                "coordinates": a_coords,
                "time_saved_min": time_saved
            },
            "recommendation": recommendation
        }

    def step_simulation(self):
        while True:
            time.sleep(2.0)
            with self.lock:
                now = time.time()
                seg_defs = self._active_segment_defs()
                seg_map = {s["id"]: s for s in seg_defs}

                for v in self.simulated_vehicles:
                    seg_id = v["segment_id"]
                    seg = seg_map.get(seg_id) or (seg_defs[0] if seg_defs else None)
                    if not seg:
                        continue
                    v["segment_id"] = seg["id"]
                    incident = self.simulated_incidents.get(seg["id"])

                    if incident:
                        v["speed"] = max(5.0, seg["baseline_speed"] * incident["speed_factor"] + random.uniform(-3, 3))
                    else:
                        v["speed"] = max(18.0, seg["baseline_speed"] + random.uniform(-8, 8))

                    coords = seg["coordinates"]
                    if coords and len(coords) >= 2:
                        step = (v["speed"] / 3600.0) * 2.0 / max(seg["length_km"], 0.5)
                        v["progress"] = (v["progress"] + step) % 1.0
                        f_idx = v["progress"] * (len(coords) - 1)
                        i0 = int(f_idx)
                        i1 = min(i0 + 1, len(coords) - 1)
                        frac = f_idx - i0
                        v["lat"] = coords[i0][0] + (coords[i1][0] - coords[i0][0]) * frac
                        v["lng"] = coords[i0][1] + (coords[i1][1] - coords[i0][1]) * frac
                    else:
                        v["lat"] += random.uniform(-0.0005, 0.0005)
                        v["lng"] += random.uniform(-0.0005, 0.0005)

                    self.active_reports.append({
                        "vehicle_id": v["id"],
                        "vehicle_type": v["type"].lower(),
                        "segment_id": v["segment_id"],
                        "speed": v["speed"],
                        "heading": v["heading"],
                        "lat": v["lat"],
                        "lng": v["lng"],
                        "timestamp": now
                    })
                    self.stats["total_reports_ingested"] += 1

                cutoff = now - 90
                self.active_reports = [r for r in self.active_reports if r["timestamp"] >= cutoff]


engine = TrafficAnalysisEngine()
sim_thread = threading.Thread(target=engine.step_simulation, daemon=True)
sim_thread.start()


# -------------------------------------------------------------
# HTTP Server & REST API Router
# -------------------------------------------------------------
class TrafficAppHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=STATIC_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/status":
            self.send_json_response({
                "status": "online",
                "system": "Road Crowd Detector - Traffic Congestion Detection & Rerouting System",
                "version": "1.1.0",
                "vehicle_type": engine.vehicle_type,
                "self_location": {"lat": engine.self_lat, "lng": engine.self_lng, "city": "Chitradurga, Karnataka"},
                "active_crowd_vehicles": len(engine.simulated_vehicles),
                "total_reports_ingested": engine.stats["total_reports_ingested"],
                "active_incidents": len(engine.simulated_incidents),
                "server_time": time.time()
            })
            return

        elif path == "/api/segments":
            segments = engine.get_segment_status()
            self.send_json_response({"segments": segments})
            return

        elif path == "/api/routes":
            routes_data = engine.compute_routes()
            self.send_json_response(routes_data)
            return

        elif path == "/api/telemetry/live":
            with engine.lock:
                vehicles = list(engine.simulated_vehicles)
            self.send_json_response({"vehicles": vehicles, "count": len(vehicles)})
            return

        elif path == "/api/analytics":
            segments = engine.get_segment_status()
            avg_network_speed = sum(s["current_speed"] for s in segments) / max(len(segments), 1)
            congested_count = sum(1 for s in segments if s["severity"] in ("heavy", "severe"))

            self.send_json_response({
                "network_avg_speed": round(avg_network_speed, 1),
                "total_monitored_segments": len(segments),
                "congested_segments_count": congested_count,
                "total_telemetry_reports": engine.stats["total_reports_ingested"],
                "segments_breakdown": segments
            })
            return

        if path == "/favicon.ico":
            self.path = "/favicon.svg"

        if path == "/" or path == "":
            self.path = "/index.html"

        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        try:
            data = json.loads(body)
        except Exception:
            data = {}

        if path == "/api/telemetry/report":
            engine.ingest_report(data)
            self.send_json_response({"status": "received", "vehicle_id": data.get("vehicle_id")})
            return

        elif path == "/api/vehicle-type":
            v_type = data.get("vehicle_type", "car")
            engine.set_vehicle_type(v_type)
            self.send_json_response({"status": "updated", "vehicle_type": engine.vehicle_type})
            return

        elif path == "/api/simulation/relocate":
            lat = data.get("lat")
            lng = data.get("lng")
            if lat is not None and lng is not None:
                engine.relocate_simulation(lat, lng)
            self.send_json_response({"status": "relocated", "lat": engine.center_lat, "lng": engine.center_lng})
            return

        elif path == "/api/route/custom":
            engine.set_custom_route(data)
            self.send_json_response({"status": "custom_route_active", "routes": engine.compute_routes()})
            return

        elif path == "/api/route/reset":
            engine.reset_custom_route()
            self.send_json_response({"status": "reset", "routes": engine.compute_routes()})
            return

        elif path == "/api/incident/inject":
            seg_id = data.get("segment_id")
            incident_type = data.get("type", "accident")
            speed_factor = data.get("speed_factor", 0.15)
            target_seg = engine.set_incident(seg_id, incident_type, speed_factor)

            try:
                conn = sqlite3.connect(DB_PATH)
                c = conn.cursor()
                c.execute('''
                    INSERT INTO congestion_incidents (segment_id, severity, avg_speed, baseline_speed, vehicle_count, description, status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ''', (target_seg, "heavy", 10.0, 50.0, 8, f"Injected test incident: {incident_type}", "active", time.time()))
                conn.commit()
                conn.close()
            except Exception as e:
                print(f"DB Error: {e}")

            self.send_json_response({
                "status": "incident_injected",
                "segment_id": target_seg,
                "type": incident_type,
                "speed_factor": speed_factor
            })
            return

        elif path == "/api/incident/clear":
            seg_id = data.get("segment_id")
            if seg_id:
                engine.set_incident(seg_id, "clear")
            else:
                engine.clear_all_incidents()
            self.send_json_response({"status": "cleared"})
            return

        self.send_response(404)
        self.end_headers()

    def send_json_response(self, data, status_code=200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def run_server():
    httpd = ThreadedHTTPServer(("", PORT), TrafficAppHandler)
    print("============================================================")
    print("  ROAD CROWD DETECTOR - SMART ROAD FLOW ANALYSIS SERVER")
    print("  Live Real-Time Traffic & Route Recommendation System")
    print(f"  Access Web App at: http://127.0.0.1:{PORT}")
    print("============================================================")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
        httpd.server_close()


if __name__ == "__main__":
    run_server()
