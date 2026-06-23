from flask import Flask, jsonify
from flask_cors import CORS
import threading
import psutil
import os

app = Flask(__name__)
CORS(app)

stress_active = False
stress_thread = None


def cpu_burn():
    """Burn CPU cycles to simulate high load."""
    global stress_active
    while stress_active:
        x = 0
        for i in range(1000000):
            x += i * i


@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        "service": "product-service",
        "status": "healthy"
    })


@app.route('/data', methods=['GET'])
def data():
    return jsonify({
        "products": [
            {"id": 1, "name": "Laptop", "price": 999.99, "stock": 50},
            {"id": 2, "name": "Phone", "price": 699.99, "stock": 120}
        ]
    })


@app.route('/stress/start', methods=['POST'])
def start_stress():
    global stress_active, stress_thread
    if stress_active:
        return jsonify({"message": "stress already running"})
    stress_active = True
    stress_thread = threading.Thread(target=cpu_burn, daemon=True)
    stress_thread.start()
    return jsonify({"message": "stress started"})


@app.route('/stress/stop', methods=['POST'])
def stop_stress():
    global stress_active
    stress_active = False
    return jsonify({"message": "stress stopped"})


@app.route('/stress/status', methods=['GET'])
def stress_status():
    cpu_percent = psutil.cpu_percent(interval=0.1)
    return jsonify({
        "stressing": stress_active,
        "cpu_percent": cpu_percent
    })


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5002))
    app.run(host='0.0.0.0', port=port)
