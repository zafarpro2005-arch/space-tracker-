const express = require('express');
const router = express.Router();
const satService = require('../services/satellitePositionService');

// Все позиции
router.get('/positions', (req, res) => {
  try {
    const positions = satService.getAllPositions();
    res.json({ success: true, count: positions.length, data: positions });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Один спутник
router.get('/:noradId', (req, res) => {
  try {
    const sat = satService.satellites.get(req.params.noradId);
    if (!sat) return res.status(404).json({ error: 'Не найден' });
    const position = satService.getPosition(sat.satrec);
    res.json({ success: true, data: { name: sat.name, position } });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Расчёт пролётов над локацией
router.post('/passes', (req, res) => {
  try {
    const { latitude, longitude, minElevation = 10, hoursAhead = 6 } = req.body;
    if (!latitude || !longitude) {
      return res.status(400).json({ error: 'Нужны latitude и longitude' });
    }

    const passes = [];
    const now = new Date();
    const end = new Date(now.getTime() + hoursAhead * 3600000);
    
    satService.satellites.forEach((sat) => {
      let step = new Date(now);
      while (step < end) {
        const pos = satService.getPosition(sat.satrec, step);
        if (pos) {
          const elevation = calculateElevation(latitude, longitude, pos.latitude, pos.longitude, pos.height);
          if (elevation > minElevation) {
            passes.push({
              noradId: sat.noradId,
              name: sat.name,
              time: step.toISOString(),
              elevation: elevation.toFixed(1),
              lat: pos.latitude.toFixed(2),
              lon: pos.longitude.toFixed(2),
              height: pos.height.toFixed(0)
            });
          }
        }
        step = new Date(step.getTime() + 30000); // шаг 30 секунд
      }
    });

    // Сортируем по времени и берём топ-20
    passes.sort((a, b) => new Date(a.time) - new Date(b.time));
    res.json({ success: true, count: passes.length, passes: passes.slice(0, 20) });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Упрощённый расчёт элевации
function calculateElevation(obsLat, obsLon, satLat, satLon, satAlt) {
  const R = 6371;
  const dLat = (satLat - obsLat) * Math.PI / 180;
  const dLon = (satLon - obsLon) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(obsLat*Math.PI/180) * Math.cos(satLat*Math.PI/180) * Math.sin(dLon/2)**2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  const distance = R * c;
  const elevation = Math.atan2(satAlt - distance, distance) * 180 / Math.PI;
  return Math.max(0, elevation);
}

module.exports = router;