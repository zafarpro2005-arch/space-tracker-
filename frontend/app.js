import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const container = document.getElementById('globe-container');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 1000);
camera.position.set(0, 0, 3.5);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(container.clientWidth, container.clientHeight);
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.3;

const light = new THREE.DirectionalLight(0xffffff, 1.5);
light.position.set(5, 3, 5);
scene.add(light);
scene.add(new THREE.AmbientLight(0x444444));

const starsGeo = new THREE.BufferGeometry();
const arr = [];
for (let i = 0; i < 2000; i++) {
  arr.push((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
}
starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
scene.add(new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.015 })));

const earthGroup = new THREE.Group();
scene.add(earthGroup);
const earth = new THREE.Mesh(
  new THREE.SphereGeometry(1, 64, 64),
  new THREE.MeshPhongMaterial({ map: new THREE.TextureLoader().load('https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg') })
);
earthGroup.add(earth);
earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1.02, 64, 64), new THREE.MeshPhongMaterial({ color: 0x4488ff, transparent: true, opacity: 0.15 })));

let activeFilter = 'all';
let searchQuery = '';
let favorites = JSON.parse(localStorage.getItem('favorites') || '[]');
let notifyEnabled = false;
let notifyMinutes = 5;
let observerLat = 55.75;
let observerLon = 37.61;
let notifiedPasses = new Set();

const filters = { all: 'Все', starlink: 'Starlink', navigation: 'Навигация', weather: 'Метео', communication: 'Связь', science: 'Наука', station: 'Станции', military: 'Военные', favorites: '⭐ Избранное' };

function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 800;
    osc.type = 'sine';
    gain.gain.value = 0.3;
    osc.start();
    setTimeout(() => { osc.frequency.value = 1000; }, 200);
    setTimeout(() => { osc.stop(); }, 500);
  } catch(e) {}
}

function showNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body, icon: '🛰' });
  }
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;bottom:20px;right:20px;background:#1a1a2e;color:#fff;padding:15px;border-radius:8px;border:1px solid #ffdd00;z-index:9999;max-width:300px;animation:slideIn 0.5s;';
  div.innerHTML = `<strong>🔔 ${title}</strong><p style="font-size:12px;margin:5px 0;">${body}</p><button onclick="this.parentElement.remove()" style="background:none;border:none;color:#888;cursor:pointer;float:right;">✕</button>`;
  document.body.appendChild(div);
  playNotificationSound();
  setTimeout(() => div.remove(), 5000);
}

function createNotifyPanel() {
  const panel = document.createElement('div');
  panel.id = 'notify-panel';
  panel.style.cssText = 'position:absolute;bottom:10px;right:10px;z-index:100;background:#1a1a2e;padding:10px;border-radius:8px;color:#fff;font-size:12px;';
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;"><strong>🔔 Уведомления</strong><button id="close-notify" style="background:none;border:none;color:#fff;cursor:pointer;font-size:16px;">✕</button></div>';
  
  const toggle = document.createElement('button');
  toggle.textContent = notifyEnabled ? '🔔 Выключить' : '🔕 Включить';
  toggle.style.cssText = 'padding:5px 10px;margin:5px 0;background:#333;color:#fff;border:1px solid #555;border-radius:4px;cursor:pointer;width:100%;';
  toggle.onclick = async () => {
    if (!notifyEnabled) {
      if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    }
    notifyEnabled = !notifyEnabled;
    toggle.textContent = notifyEnabled ? '🔔 Выключить' : '🔕 Включить';
    if (notifyEnabled) showNotification('Уведомления включены!', 'Оповещения о пролётах');
  };
  panel.appendChild(toggle);
  
  const label = document.createElement('label');
  label.textContent = 'За сколько минут: ';
  label.style.cssText = 'display:block;margin-top:5px;';
  const select = document.createElement('select');
  select.style.cssText = 'background:#333;color:#fff;border:1px solid #555;padding:3px;';
  [1, 3, 5, 10, 15].forEach(m => {
    const opt = document.createElement('option');
    opt.value = m; opt.textContent = m + ' мин';
    if (m === notifyMinutes) opt.selected = true;
    select.appendChild(opt);
  });
  select.onchange = () => { notifyMinutes = parseInt(select.value); };
  label.appendChild(select);
  panel.appendChild(label);
  
  document.body.appendChild(panel);
  document.getElementById('close-notify').onclick = () => panel.remove();
}

function createSearchBox() {
  const div = document.createElement('div');
  div.style.cssText = 'position:absolute;top:50px;left:10px;z-index:100;';
  const input = document.createElement('input');
  input.id = 'search-input';
  input.placeholder = '🔍 Поиск спутника...';
  input.style.cssText = 'padding:5px 10px;background:#1a1a2e;color:#fff;border:1px solid #444;border-radius:4px;width:200px;font-size:12px;';
  input.oninput = (e) => { searchQuery = e.target.value.toLowerCase(); updateMarkers(); };
  div.appendChild(input);
  document.body.appendChild(div);
}

function createFilterButtons() {
  const div = document.createElement('div');
  div.id = 'filter-buttons';
  div.style.cssText = 'position:absolute;top:10px;left:10px;z-index:100;display:flex;flex-wrap:wrap;gap:5px;';
  Object.entries(filters).forEach(([k, v]) => {
    const btn = document.createElement('button');
    btn.textContent = v;
    btn.style.cssText = 'padding:5px 10px;background:#1a1a2e;color:#fff;border:1px solid #444;border-radius:4px;cursor:pointer;font-size:12px;';
    btn.onclick = () => { activeFilter = k; updateMarkers(); };
    div.appendChild(btn);
  });
  document.body.appendChild(div);
}

function createPassPanel() {
  const panel = document.createElement('div');
  panel.id = 'pass-panel';
  panel.style.cssText = 'position:absolute;top:10px;right:10px;z-index:100;background:#1a1a2e;padding:10px;border-radius:8px;color:#fff;font-size:12px;max-width:250px;max-height:400px;overflow-y:auto;';
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;"><strong>🔔 Ближайшие пролёты</strong><button id="close-passes" style="background:none;border:none;color:#fff;cursor:pointer;font-size:16px;">✕</button></div>';
  
  const latInput = document.createElement('input');
  latInput.placeholder = 'Широта (55.75)';
  latInput.value = observerLat;
  latInput.style.cssText = 'width:100%;margin:3px 0;padding:3px;background:#333;color:#fff;border:1px solid #555;';
  const lonInput = document.createElement('input');
  lonInput.placeholder = 'Долгота (37.61)';
  lonInput.value = observerLon;
  lonInput.style.cssText = 'width:100%;margin:3px 0;padding:3px;background:#333;color:#fff;border:1px solid #555;';
  const btn = document.createElement('button');
  btn.textContent = 'Найти пролёты';
  btn.style.cssText = 'width:100%;padding:5px;background:#3333aa;color:#fff;border:none;border-radius:4px;cursor:pointer;';
  const resultDiv = document.createElement('div');
  resultDiv.id = 'pass-results';
  resultDiv.style.cssText = 'margin-top:5px;font-size:11px;';
  
  btn.onclick = async () => {
    observerLat = parseFloat(latInput.value) || 55.75;
    observerLon = parseFloat(lonInput.value) || 37.61;
    resultDiv.innerHTML = 'Загрузка...';
    try {
      const res = await fetch('https://space-tracker-server.onrender.com/api/satellites/passes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: observerLat, longitude: observerLon, minElevation: 5, hoursAhead: 6 })
      });
      const data = await res.json();
      if (data.passes.length === 0) resultDiv.innerHTML = '<p style="color:#888">Нет пролётов</p>';
      else resultDiv.innerHTML = data.passes.slice(0, 10).map(p => `<div style="margin:3px 0;padding:3px;background:#222;border-radius:3px;">🛰 ${p.name}<br>🕐 ${new Date(p.time).toLocaleTimeString()}<br>📡 ${p.elevation}° над горизонтом</div>`).join('');
    } catch (e) { resultDiv.innerHTML = 'Ошибка'; }
  };
  
  panel.appendChild(latInput);
  panel.appendChild(lonInput);
  panel.appendChild(btn);
  panel.appendChild(resultDiv);
  document.body.appendChild(panel);
  document.getElementById('close-passes').onclick = () => panel.remove();
}

async function checkPassesForNotify() {
  if (!notifyEnabled) return;
  try {
    const res = await fetch('https://space-tracker-server.onrender.com/api/satellites/passes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ latitude: observerLat, longitude: observerLon, minElevation: 10, hoursAhead: 1 })
    });
    const data = await res.json();
    data.passes.forEach(p => {
      const timeUntil = (new Date(p.time) - new Date()) / 60000;
      const key = p.name + p.time;
      if (timeUntil > 0 && timeUntil <= notifyMinutes && !notifiedPasses.has(key)) {
        notifiedPasses.add(key);
        showNotification('🛰 Пролёт спутника!', `${p.name} через ${Math.round(timeUntil)} мин! Высота: ${p.elevation}°`);
      }
    });
  } catch(e) {}
}

async function loadCountryBorders() {
  try {
    const res = await fetch('https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson');
    const geoJson = await res.json();
    geoJson.features.forEach(f => {
      const c = f.geometry.coordinates;
      if (f.geometry.type === 'Polygon') drawBorder(c[0]);
      else if (f.geometry.type === 'MultiPolygon') c.forEach(p => drawBorder(p[0]));
    });
  } catch (e) {}
}
function drawBorder(coords) {
  const pts = coords.map(([lon, lat]) => toVec3(lat, lon, 1.006));
  if (pts.length > 2) earthGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.3 })));
}

function getCountry(lat, lon) {
  const c = [
    { n: 'Россия', la: 41, lA: 82, lo: 19, lO: 169 }, { n: 'США', la: 24, lA: 49, lo: -125, lO: -66 },
    { n: 'Китай', la: 18, lA: 54, lo: 73, lO: 135 }, { n: 'Канада', la: 42, lA: 83, lo: -141, lO: -52 },
    { n: 'Бразилия', la: -34, lA: 6, lo: -74, lO: -34 }, { n: 'Австралия', la: -39, lA: -11, lo: 113, lO: 154 },
    { n: 'Индия', la: 8, lA: 36, lo: 68, lO: 97 }, { n: 'Япония', la: 30, lA: 46, lo: 128, lO: 146 },
  ];
  for (const x of c) { if (lat >= x.la && lat <= x.lA && lon >= x.lo && lon <= x.lO) return x.n; }
  return 'Океан';
}

function getCategory(name) {
  const n = name.toUpperCase();
  if (n.includes('STARLINK')) return 'starlink';
  if (n.includes('GPS') || n.includes('GLONASS') || n.includes('GALILEO') || n.includes('BEIDOU')) return 'navigation';
  if (n.includes('NOAA') || n.includes('METEOR') || n.includes('GOES')) return 'weather';
  if (n.includes('ONEWEB') || n.includes('IRIDIUM') || n.includes('INTELSAT')) return 'communication';
  if (n.includes('ISS') || n.includes('TIANGONG')) return 'station';
  if (n.includes('HUBBLE') || n.includes('CHANDRA')) return 'science';
  if (n.includes('COSMOS') || n.includes('YAOGAN') || n.includes('USA')) return 'military';
  return 'other';
}
function getColor(name) {
  const c = { starlink: 0x33ff33, navigation: 0xffaa00, weather: 0x3388ff, communication: 0x00ffff, science: 0xffff00, station: 0xff3333, military: 0xff4444, other: 0xffffff };
  return c[getCategory(name)] || 0xffffff;
}

function toggleFavorite(name) {
  if (favorites.includes(name)) favorites = favorites.filter(f => f !== name);
  else favorites.push(name);
  localStorage.setItem('favorites', JSON.stringify(favorites));
  updateMarkers();
}

let sats = [];
const markers = [];
function toVec3(lat, lon, r) {
  const p = (90 - lat) * Math.PI / 180, t = (lon + 180) * Math.PI / 180;
  return new THREE.Vector3(-r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t));
}

function updateMarkers() {
  markers.forEach(m => scene.remove(m));
  markers.length = 0;
  let filtered = sats;
  if (activeFilter === 'favorites') filtered = filtered.filter(s => favorites.includes(s.name));
  else if (activeFilter !== 'all') filtered = filtered.filter(s => s.category === activeFilter);
  if (searchQuery) filtered = filtered.filter(s => s.name.toLowerCase().includes(searchQuery));
  const MAX = 300;
  filtered = filtered.slice(0, MAX);
  filtered.forEach(s => {
    const pos = toVec3(s.lat, s.lon, 1.08);
    const isFav = favorites.includes(s.name);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(isFav ? 0.02 : 0.012, 6, 6), new THREE.MeshBasicMaterial({ color: isFav ? 0xffdd00 : s.color }));
    dot.position.copy(pos); dot.userData = s; scene.add(dot); markers.push(dot);
  });
  document.getElementById('satellites-list').innerHTML = filtered.slice(0, 15).map(s => {
    const isFav = favorites.includes(s.name);
    return `<div class="satellite-card" onclick="window.toggleFavorite('${s.name.replace(/'/g, "\\'")}')" style="cursor:pointer;"><strong>${isFav ? '⭐' : '🛰'} ${s.name}</strong><p style="color:#aaa;font-size:11px">📍 ${s.lat.toFixed(1)}° ${s.lon.toFixed(1)}°<br>🏁 ${s.country} | ⚡${s.speed}км/с | 📏${s.height}км</p></div>`;
  }).join('');
  document.getElementById('sat-count').textContent = `Показано: ${filtered.length} / ${sats.length} | ${filters[activeFilter]} | ⭐${favorites.length}`;
}

window.toggleFavorite = toggleFavorite;

async function loadSats() {
  try {
    const res = await fetch('https://space-tracker-server.onrender.com/api/satellites/positions');
    const json = await res.json();
    if (!json.data) return;
    sats = json.data.map(s => ({
      name: s.name, lat: s.latitude, lon: s.longitude,
      height: s.height ? s.height.toFixed(0) : '?',
      speed: s.speed ? s.speed.toFixed(2) : '?',
      direction: s.direction || '?', orbitType: s.orbitType || '?',
      color: getColor(s.name), category: getCategory(s.name),
      country: getCountry(s.latitude, s.longitude)
    }));
    updateMarkers();
  } catch (e) {}
}

const raycaster = new THREE.Raycaster(), mouse = new THREE.Vector2();
renderer.domElement.addEventListener('click', e => {
  const rect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  const hits = raycaster.intersectObjects(markers);
  if (hits.length > 0) {
    const s = hits[0].object.userData;
    const isFav = favorites.includes(s.name);
    document.getElementById('satellites-list').innerHTML = `
      <div class="satellite-card" style="border-left:3px solid #${s.color.toString(16)}">
        <strong>${isFav ? '⭐' : '🛰'} ${s.name}</strong>
        <p style="color:#aaa;font-size:12px">📍 ${s.lat.toFixed(3)}° ${s.lon.toFixed(3)}°<br>🏁 ${s.country} | 🧭 ${s.direction}<br>⚡ ${s.speed} км/с | 📏 ${s.height} км | ${s.orbitType}</p>
        <button onclick="window.toggleFavorite('${s.name.replace(/'/g, "\\'")}')" style="padding:3px 8px;background:#333;color:#ffdd00;border:1px solid #ffdd00;border-radius:3px;cursor:pointer;">${isFav ? '⭐ Убрать' : '☆ В избранное'}</button>
      </div>`;
  }
});

createSearchBox();
createFilterButtons();
createPassPanel();
createNotifyPanel();
loadCountryBorders();
setInterval(loadSats, 3000);
setInterval(checkPassesForNotify, 30000);
loadSats();

function animate() {
  requestAnimationFrame(animate);
  earthGroup.rotation.y += 0.0003;
  controls.update();
  renderer.render(scene, camera);
}
animate();
window.addEventListener('resize', () => {
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
});