const express = require('express');
const cors = require('cors');
const path = require('path');
const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

const satelliteService = require('../server/services/satellitePositionService');

(async () => {
  try {
    const activeSats = await satelliteService.loadTLEFromCelesTrak();
    
    if (activeSats.length === 0) {
      console.log('⚠️ Источники недоступны, загружаем локальные данные...');
      const tlePath = path.join(__dirname, '..', 'server', 'data', 'tle_full.txt');
      const fileSats = await satelliteService.loadTLEFromFile(tlePath);
      satelliteService.initializeSatellites(fileSats);
    } else {
      satelliteService.initializeSatellites(activeSats);
    }
    
    console.log('✅ Готово!');
  } catch (err) {
    console.error('❌ Ошибка:', err.message);
  }
})();

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', objects: satelliteService.satellites.size });
});

app.use('/api/satellites', require('../server/routes/satellites'));

app.listen(PORT, () => {
  console.log('🚀 Бэкенд: http://localhost:' + PORT);
});