const satellite = require('satellite.js');
const fs = require('fs').promises;

class SatellitePositionService {
  constructor() {
    this.satellites = new Map();
  }

  async loadTLEFromFile(filePath) {
    try {
      const tleData = await fs.readFile(filePath, 'utf8');
      return this.parseTLE(tleData);
    } catch (error) {
      console.error('Ошибка загрузки TLE:', error);
      return [];
    }
  }

  async loadTLEFromCelesTrak() {
    try {
      console.log('📡 Загружаем спутники с CelesTrak...');
      const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
      
      const response = await fetch('https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle');
      
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      
      const tleData = await response.text();
      const satellites = this.parseTLE(tleData);
      console.log(`✅ Загружено активных: ${satellites.length}`);
      return satellites;
    } catch (error) {
      console.error('❌ Ошибка CelesTrak:', error.message);
      return [];
    }
  }

  async loadDebrisFromCelesTrak() {
    try {
      console.log('📡 Загружаем мусор...');
      const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
      
      const response = await fetch('https://celestrak.org/NORAD/elements/gp.php?GROUP=debris&FORMAT=tle');
      
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      
      const tleData = await response.text();
      const debris = this.parseTLE(tleData);
      console.log(`✅ Загружено мусора: ${debris.length}`);
      return debris;
    } catch (error) {
      console.error('❌ Ошибка:', error.message);
      return [];
    }
  }

  parseTLE(tleString) {
    const lines = tleString.trim().split('\n');
    const satellites = [];

    for (let i = 0; i < lines.length; i += 3) {
      if (lines[i + 2]) {
        try {
          const name = lines[i].trim();
          const line1 = lines[i + 1].trim();
          const line2 = lines[i + 2].trim();

          if (line1.length === 69 && line2.length === 69) {
            const satrec = satellite.twoline2satrec(line1, line2);
            const noradId = line1.substring(2, 7).trim();

            satellites.push({
              noradId,
              name,
              satrec,
              lastUpdated: new Date()
            });
          }
        } catch (err) {}
      }
    }
    return satellites;
  }

  getPosition(satrec, date = new Date()) {
    try {
      const posVel = satellite.propagate(satrec, date);
      if (!posVel.position) return null;

      const gmst = satellite.gstime(date);
      const gd = satellite.eciToGeodetic(posVel.position, gmst);

      const speed = Math.sqrt(posVel.velocity.x**2 + posVel.velocity.y**2 + posVel.velocity.z**2);
      const lat = satellite.degreesLat(gd.latitude);
      const lon = satellite.degreesLong(gd.longitude);
      
      let direction = Math.abs(posVel.velocity.y) > Math.abs(posVel.velocity.x) ?
        (posVel.velocity.y > 0 ? '↑ север' : '↓ юг') :
        (posVel.velocity.x > 0 ? '→ восток' : '← запад');

      let orbitType = gd.height > 35786 ? 'HEO' : gd.height > 2000 ? 'MEO' : 'LEO';

      return { latitude: lat, longitude: lon, height: gd.height, speed, direction, orbitType };
    } catch (error) { return null; }
  }

  getAllPositions(timestamp = new Date()) {
    const positions = [];
    this.satellites.forEach((sat) => {
      const pos = this.getPosition(sat.satrec, timestamp);
      if (pos) positions.push({ noradId: sat.noradId, name: sat.name, ...pos });
    });
    return positions;
  }

  initializeSatellites(arr) {
    arr.forEach(sat => this.satellites.set(sat.noradId, sat));
    console.log(`📦 В кэше: ${this.satellites.size} объектов`);
  }
}

module.exports = new SatellitePositionService();