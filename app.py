from flask import Flask, render_template, jsonify, request
from flask_cors import CORS
import json
import random
import numpy as np
from datetime import datetime, timedelta
import sqlite3
import threading
import time

app = Flask(__name__)
CORS(app)

class WaterQualitySystem:
    def __init__(self):
        self.sensors = [
            {"id": "WQ_001", "region": "Assam", "district": "Guwahati", "lat": 26.1445, "lng": 91.7362,
             "type": "river"},
            {"id": "WQ_002", "region": "Assam", "district": "Silchar", "lat": 24.8333, "lng": 92.7789, "type": "lake"},
            {"id": "WQ_003", "region": "Meghalaya", "district": "Shillong", "lat": 25.5788, "lng": 91.8933,
             "type": "mountain_stream"},
            {"id": "WQ_004", "region": "Manipur", "district": "Imphal", "lat": 24.8170, "lng": 93.9368,
             "type": "urban_water"},
            {"id": "WQ_005", "region": "Mizoram", "district": "Aizawl", "lat": 23.7271, "lng": 92.7176,
             "type": "hill_spring"},
            {"id": "WQ_006", "region": "Nagaland", "district": "Kohima", "lat": 25.6751, "lng": 94.1086,
             "type": "contaminated_source"},
            {"id": "WQ_007", "region": "Tripura", "district": "Agartala", "lat": 23.8315, "lng": 91.2868,
             "type": "pond"},
            {"id": "WQ_008", "region": "Arunachal Pradesh", "district": "Itanagar", "lat": 27.0844, "lng": 93.6053,
             "type": "glacier_fed"},
            {"id": "WQ_009", "region": "Sikkim", "district": "Gangtok", "lat": 27.3389, "lng": 88.6065,
             "type": "pristine_spring"},
            {"id": "WQ_010", "region": "Assam", "district": "Dibrugarh", "lat": 27.4728, "lng": 94.9120,
             "type": "industrial_area"}
        ]

        self.alerts = []
        self.init_database()

    def init_database(self):
        conn = sqlite3.connect('water_quality_working.db')
        cursor = conn.cursor()
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS sensor_readings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sensor_id TEXT,
                timestamp DATETIME,
                ph REAL, turbidity REAL, temperature REAL,
                tds REAL, dissolved_oxygen REAL, flow_rate REAL,
                region TEXT, district TEXT,
                quality_score REAL, outbreak_probability REAL
            )
        ''')
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sensor_id TEXT, region TEXT, district TEXT,
                alert_level TEXT, message TEXT,
                timestamp DATETIME, acknowledged BOOLEAN DEFAULT FALSE
            )
        ''')
        conn.commit()
        conn.close()

    def calculate_water_quality_score(self, reading):
        """Calculate water quality score (0-100)"""
        ph_score = 100 if 6.5 <= reading['ph'] <= 8.5 else 70 if 6.0 <= reading['ph'] <= 9.0 else 30
        turb_score = 100 if reading['turbidity'] <= 2.4 else 70 if reading['turbidity'] <= 4 else 30
        temp_score = 100 if 20 <= reading['temperature'] <= 25 else 80 if 18 <= reading['temperature'] <= 28 else 50
        tds_score = 100 if 200 <= reading['tds'] <= 500 else 70 if reading['tds'] <= 600 else 30
        do_score = 100 if reading['dissolved_oxygen'] >= 6 else 60 if reading['dissolved_oxygen'] >= 4 else 20

        return round((ph_score * 0.25 + turb_score * 0.25 + temp_score * 0.15 +
                      tds_score * 0.15 + do_score * 0.20), 1)

    def predict_outbreak_risk(self, reading):
        """Predict outbreak risk based on water quality parameters"""
        risk_factors = 0

        # More realistic criteria for risk factors
        risk_factors += 1 if reading['ph'] < 6.0 or reading['ph'] > 9.0 else 0
        risk_factors += 1 if reading['turbidity'] > 4.0 else 0
        risk_factors += 1 if reading['tds'] > 800 else 0
        risk_factors += 1 if reading['dissolved_oxygen'] < 4.0 else 0
        risk_factors += 1 if reading['temperature'] > 30 else 0

        # Calculate probability
        if risk_factors >= 4:
            probability = 0.75 + random.uniform(-0.10, 0.10)
            risk_level = "CRITICAL"
        elif risk_factors >= 3:
            probability = 0.55 + random.uniform(-0.10, 0.10)
            risk_level = "HIGH"
        elif risk_factors >= 2:
            probability = 0.35 + random.uniform(-0.10, 0.10)
            risk_level = "MODERATE"
        elif risk_factors >= 1:
            probability = 0.15 + random.uniform(-0.05, 0.10)
            risk_level = "LOW-MODERATE"
        else:
            probability = 0.05 + random.uniform(0, 0.05)
            risk_level = "LOW"

        return {
            'outbreak_probability': round(max(0, min(1, probability)), 3),
            'risk_level': risk_level,
            'confidence': round(random.uniform(0.85, 0.95), 3),
            'risk_factors': risk_factors
        }

    def generate_reading(self, sensor):
        """Generate realistic sensor reading"""
        base_values = {
            "river": {"ph": 7.2, "turbidity": 1.8, "temp": 23, "tds": 400, "do": 7.2},
            "lake": {"ph": 7.3, "turbidity": 1.2, "temp": 24, "tds": 350, "do": 7.8},
            "mountain_stream": {"ph": 7.5, "turbidity": 0.6, "temp": 20, "tds": 180, "do": 9.2},
            "urban_water": {"ph": 7.0, "turbidity": 2.2, "temp": 25, "tds": 480, "do": 6.5},
            "hill_spring": {"ph": 7.6, "turbidity": 0.3, "temp": 21, "tds": 120, "do": 8.8},
            "contaminated_source": {"ph": 6.2, "turbidity": 4.2, "temp": 27, "tds": 650, "do": 4.5},
            "pond": {"ph": 7.1, "turbidity": 2.5, "temp": 26, "tds": 380, "do": 6.8},
            "glacier_fed": {"ph": 7.8, "turbidity": 0.2, "temp": 18, "tds": 80, "do": 9.8},
            "pristine_spring": {"ph": 7.7, "turbidity": 0.1, "temp": 19, "tds": 100, "do": 9.5},
            "industrial_area": {"ph": 6.5, "turbidity": 3.2, "temp": 28, "tds": 580, "do": 5.2}
        }

        base = base_values.get(sensor["type"], base_values["river"])

        # Generate realistic readings with smaller variations
        reading = {
            "sensor_id": sensor["id"],
            "region": sensor["region"],
            "district": sensor["district"],
            "latitude": sensor["lat"],
            "longitude": sensor["lng"],
            "timestamp": datetime.now().isoformat(),
            "ph": round(max(5.5, min(9.0, base["ph"] + random.gauss(0, 0.2))), 2),
            "turbidity": round(max(0, base["turbidity"] + random.gauss(0, 0.3)), 2),
            "temperature": round(base["temp"] + random.gauss(0, 1.2), 1),
            "tds": round(max(0, base["tds"] + random.gauss(0, 40)), 0),
            "dissolved_oxygen": round(max(0, base["do"] + random.gauss(0, 0.6)), 2),
            "flow_rate": round(max(0, 50 + random.gauss(0, 10)), 1),
            "battery_level": round(random.uniform(85, 100), 1),
            "source_type": sensor["type"]
        }

        # Calculate quality score and prediction
        reading["quality_score"] = self.calculate_water_quality_score(reading)
        prediction = self.predict_outbreak_risk(reading)
        reading.update(prediction)

        # Generate alerts for high-risk readings
        should_generate_alert = False

        if sensor["type"] == "contaminated_source":
            if random.random() < 0.6 and prediction["risk_level"] in ["HIGH", "CRITICAL"]:
                should_generate_alert = True
        elif sensor["type"] == "industrial_area":
            if random.random() < 0.4 and prediction["risk_level"] in ["MODERATE", "HIGH", "CRITICAL"]:
                should_generate_alert = True
        else:
            if random.random() < 0.1 and prediction["risk_level"] in ["HIGH", "CRITICAL"]:
                should_generate_alert = True

        if should_generate_alert:
            self.generate_alert(reading)

        return reading

    def generate_alert(self, reading):
        """Generate alert for high-risk readings"""
        if reading["risk_level"] == "CRITICAL":
            alert_level = "critical"
            message = f"CRITICAL: Immediate attention required at {reading['district']}, {reading['region']}. Outbreak probability: {reading['outbreak_probability']:.1%}"
        elif reading["risk_level"] == "HIGH":
            alert_level = "warning"
            message = f"HIGH RISK: Water quality concerns at {reading['district']}, {reading['region']}. Outbreak probability: {reading['outbreak_probability']:.1%}"
        else:
            alert_level = "warning"
            message = f"MODERATE RISK: Monitor water quality at {reading['district']}, {reading['region']}. Outbreak probability: {reading['outbreak_probability']:.1%}"

        alert = {
            "id": len(self.alerts) + 1,
            "sensor_id": reading["sensor_id"],
            "region": reading["region"],
            "district": reading["district"],
            "alert_level": alert_level,
            "message": message,
            "timestamp": datetime.now().isoformat(),
            "acknowledged": False
        }
        self.alerts.append(alert)

        # Store in database
        conn = sqlite3.connect('water_quality_working.db')
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO alerts (sensor_id, region, district, alert_level, message, timestamp)
            VALUES (?, ?, ?, ?, ?, ?)
        ''', (alert["sensor_id"], alert["region"], alert["district"],
              alert["alert_level"], alert["message"], alert["timestamp"]))
        conn.commit()
        conn.close()

    def get_all_readings(self):
        """Get current readings from all sensors"""
        readings = []
        for sensor in self.sensors:
            reading = self.generate_reading(sensor)

            # Store in database
            conn = sqlite3.connect('water_quality_working.db')
            cursor = conn.cursor()
            cursor.execute('''
                INSERT INTO sensor_readings 
                (sensor_id, timestamp, ph, turbidity, temperature, tds, dissolved_oxygen, flow_rate,
                 region, district, quality_score, outbreak_probability)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (reading["sensor_id"], reading["timestamp"], reading["ph"], reading["turbidity"],
                  reading["temperature"], reading["tds"], reading["dissolved_oxygen"],
                  reading["flow_rate"], reading["region"], reading["district"],
                  reading["quality_score"], reading["outbreak_probability"]))
            conn.commit()
            conn.close()

            readings.append(reading)
        return readings

# Initialize system
water_system = WaterQualitySystem()

# Routes
@app.route('/')
def dashboard():
    return render_template('dashboard.html')

@app.route('/api/sensor-data')
def get_sensor_data():
    try:
        readings = water_system.get_all_readings()
        return jsonify({
            "sensors": readings,
            "total_sensors": len(readings),
            "timestamp": datetime.now().isoformat(),
            "system_status": "online"
        })
    except Exception as e:
        print(f"Error in sensor-data: {str(e)}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/alerts')
def get_alerts():
    try:
        return jsonify({
            "alerts": water_system.alerts[-10:],  # Last 10 alerts
            "total_alerts": len(water_system.alerts)
        })
    except Exception as e:
        print(f"Error in alerts: {str(e)}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/regional-summary')
def get_regional_summary():
    try:
        readings = water_system.get_all_readings()
        regions = {}

        for reading in readings:
            region = reading["region"]
            if region not in regions:
                regions[region] = {
                    "region": region,
                    "sensors": 0,
                    "avg_quality": 0,
                    "avg_risk": 0,
                    "status": "safe"
                }

            regions[region]["sensors"] += 1
            regions[region]["avg_quality"] += reading["quality_score"]
            regions[region]["avg_risk"] += reading["outbreak_probability"]

        # Calculate averages
        for region_data in regions.values():
            count = region_data["sensors"]
            region_data["avg_quality"] = round(region_data["avg_quality"] / count, 1)
            region_data["avg_risk"] = round(region_data["avg_risk"] / count, 3)

            # Determine status
            if region_data["avg_risk"] > 0.5:
                region_data["status"] = "critical"
            elif region_data["avg_risk"] > 0.25:
                region_data["status"] = "warning"
            else:
                region_data["status"] = "safe"

        return jsonify(list(regions.values()))
    except Exception as e:
        print(f"Error in regional-summary: {str(e)}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/acknowledge-alert/<int:alert_id>', methods=['POST', 'GET'])
def acknowledge_alert(alert_id):
    try:
        print(f"🔄 Attempting to acknowledge alert ID: {alert_id}")

        # Find and acknowledge the alert
        for alert in water_system.alerts:
            if alert["id"] == alert_id:
                alert["acknowledged"] = True
                print(f"✅ Alert {alert_id} acknowledged successfully")
                return jsonify({"status": "acknowledged", "alert_id": alert_id})

        print(f"⚠️ Alert {alert_id} not found")
        return jsonify({"status": "alert not found", "alert_id": alert_id}), 404

    except Exception as e:
        print(f"❌ Error acknowledging alert {alert_id}: {str(e)}")
        return jsonify({"status": "error", "message": str(e)}), 500

# Health check endpoint
@app.route('/health')
def health_check():
    return jsonify({
        "status": "healthy",
        "timestamp": datetime.now().isoformat(),
        "sensors": len(water_system.sensors),
        "alerts": len(water_system.alerts)
    })

if __name__ == '__main__':
    print("🌊 Starting Water Quality Monitoring System...")
    print("🔗 Dashboard: http://localhost:5000")
    print("🩺 Health Check: http://localhost:5000/health")
    app.run(debug=True, host='0.0.0.0', port=5000)