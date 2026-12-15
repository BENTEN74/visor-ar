// ==========================================
// VISOR AR - MVP
// Código completo y funcional
// ==========================================

// Variables globales
let userLat = null;
let userLon = null;
let userAlt = null;
let deviceHeading = 0;
let lastHeading = 0;

// Elementos de la pantalla
const video = document.getElementById('camera');
const locationDiv = document.getElementById('location');
const compassDiv = document.getElementById('compass');
const poisDiv = document.getElementById('pois');
const startBtn = document.getElementById('start-btn');
const compassBtn = document.getElementById('compass-btn');

// ==========================================
// 1. BOTÓN PRINCIPAL (Cámara + GPS)
// ==========================================
startBtn.addEventListener('click', async () => {
    startBtn.style.display = 'none';
    
    // Iniciar Cámara trasera
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: 'environment' } 
        });
        video.srcObject = stream;
    } catch (err) {
        alert('Error cámara: ' + err.message);
    }

    // Iniciar GPS
    if ('geolocation' in navigator) {
        navigator.geolocation.watchPosition(
            (position) => {
                userLat = position.coords.latitude;
                userLon = position.coords.longitude;
                userAlt = position.coords.altitude || 0;
                updateLocationDisplay();
                fetchNearbyPOIs(); // Buscar lugares cuando tengamos GPS
            },
            (err) => alert('Error GPS: ' + err.message),
            { enableHighAccuracy: true }
        );
    }

    // Mostrar botón de brújula (necesario para iOS)
    compassBtn.style.display = 'block';
});

// ==========================================
// 2. BOTÓN BRÚJULA (Separado para iOS)
// ==========================================
compassBtn.addEventListener('click', async () => {
    compassBtn.style.display = 'none';
    
    // Detectar si es iOS (necesita permiso especial)
    if (typeof DeviceOrientationEvent !== 'undefined' && 
        typeof DeviceOrientationEvent.requestPermission === 'function') {
        
        try {
            const permission = await DeviceOrientationEvent.requestPermission();
            
            if (permission === 'granted') {
                window.addEventListener('deviceorientation', handleOrientation, true);
                compassDiv.innerHTML = '🧭 Brújula activada. Mueve el móvil.';
            } else {
                compassDiv.innerHTML = '🧭 Permiso denegado. Activa "Movimiento y orientación" en Ajustes > Safari.';
            }
        } catch (err) {
            compassDiv.innerHTML = '🧭 Error: ' + err.message;
        }
    } else {
        // Android y otros navegadores
        window.addEventListener('deviceorientationabsolute', handleOrientation, true);
        window.addEventListener('deviceorientation', handleOrientation, true);
        compassDiv.innerHTML = '🧭 Brújula activada.';
    }
});

// ==========================================
// 3. MANEJADOR DE ORIENTACIÓN (Brújula)
// ==========================================
function handleOrientation(event) {
    let heading = null;
    
    // iOS usa webkitCompassHeading
    if (event.webkitCompassHeading !== undefined) {
        heading = event.webkitCompassHeading;
    } 
    // Android usa alpha (hay que invertirlo)
    else if (event.alpha !== null && event.alpha !== undefined) {
        heading = 360 - event.alpha;
    }
    
    if (heading !== null && !isNaN(heading)) {
        // Suavizar movimientos (evita saltos bruscos)
        deviceHeading = (heading + lastHeading) / 2;
        lastHeading = heading;
        updateCompassDisplay();
    }
}

// ==========================================
// 4. MOSTRAR DATOS EN PANTALLA
// ==========================================
function updateLocationDisplay() {
    locationDiv.innerHTML = `📍 ${userLat.toFixed(5)}, ${userLon.toFixed(5)}<br>Alt: ${userAlt.toFixed(0)}m`;
}

function updateCompassDisplay() {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const index = Math.round(deviceHeading / 45) % 8;
    compassDiv.innerHTML = `🧭 ${deviceHeading.toFixed(0)}° ${directions[index]}`;
}

// ==========================================
// 5. BUSCAR LUGARES CERCANOS (MODO PRUEBA)
// ==========================================
// Esta versión usa datos de ejemplo para que veas cómo funciona
// sin depender de APIs externas que fallen
async function fetchNearbyPOIs() {
    if (!userLat || !userLon) return;
    
    poisDiv.innerHTML = 'Buscando lugares... (MODO PRUEBA)';
    
    // Simulamos una pequeña espera de red
    await new Promise(r => setTimeout(r, 800));
    
    // Creamos 5 puntos de interés de prueba alrededor del usuario
    const pois = [
        {
            lat: userLat + 0.08, 
            lon: userLon + 0.02,
            tags: { name: 'Monte de Prueba Norte', natural: 'peak' }
        },
        {
            lat: userLat - 0.05, 
            lon: userLon - 0.03,
            tags: { name: 'Valle Ejemplo Sur', natural: 'valley' }
        },
        {
            lat: userLat + 0.03,
            lon: userLon - 0.09,
            tags: { name: 'Lago Test', natural: 'water' }
        },
        {
            lat: userLat - 0.02,
            lon: userLon + 0.07,
            tags: { name: 'Pueblo Ficticio', place: 'town' }
        },
        {
            lat: userLat + 0.12,
            lon: userLon + 0.05,
            tags: { name: 'Cumbre Demo', natural: 'peak' }
        }
    ];
    
    displayPOIs(pois);
}

// ==========================================
// 6. MOSTRAR LISTA DE LUGARES
// ==========================================
function displayPOIs(pois) {
    if (!pois || pois.length === 0) {
        poisDiv.innerHTML = 'No hay lugares cercanos';
        return;
    }
    
    // Calcular distancia y ordenar
    const poisWithDist = pois.map(poi => {
        const dist = calculateDistance(userLat, userLon, poi.lat, poi.lon);
        return { ...poi, distance: dist };
    }).sort((a, b) => a.distance - b.distance);
    
    let html = '<strong>Lugares cercanos:</strong><br>';
    
    // Mostrar máximo 8 lugares
    poisWithDist.slice(0, 8).forEach(poi => {
        if (!poi.tags || !poi.tags.name) return;
        
        const bearing = calculateBearing(userLat, userLon, poi.lat, poi.lon);
        let diff = bearing - deviceHeading;
        
        // Normalizar diferencia entre -180 y 180
        if (diff < -180) diff += 360;
        if (diff > 180) diff -= 360;
        
        // Determinar flecha según posición relativa
        let arrow = '•';
        if (Math.abs(diff) < 20) arrow = '⬆️';        // Al frente
        else if (diff > 20 && diff < 90) arrow = '➡️';  // Derecha
        else if (diff < -20 && diff > -90) arrow = '⬅️'; // Izquierda
        else if (Math.abs(diff) > 160) arrow = '⬇️';   // Detrás
        
        // Icono según tipo
        const type = poi.tags.natural === 'peak' ? '⛰️' : 
                     poi.tags.natural === 'volcano' ? '🌋' : 
                     poi.tags.natural === 'water' ? '💧' :
                     poi.tags.natural === 'valley' ? '🏞️' :
                     poi.tags.place === 'city' ? '🏙️' : '🏘️';
        
        html += `<br>${type} ${poi.tags.name}: ${poi.distance.toFixed(1)}km ${arrow}`;
    });
    
    poisDiv.innerHTML = html;
}

// ==========================================
// 7. FÓRMULAS MATEMÁTICAS
// ==========================================

// Calcular distancia entre dos puntos GPS (fórmula Haversine)
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radio de la Tierra en km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

// Calcular rumbo (bearing) entre dos puntos GPS
function calculateBearing(lat1, lon1, lat2, lon2) {
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const y = Math.sin(dLon) * Math.cos(lat2 * Math.PI/180);
    const x = Math.cos(lat1 * Math.PI/180) * Math.sin(lat2 * Math.PI/180) -
              Math.sin(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) * Math.cos(dLon);
    let brng = Math.atan2(y, x) * 180 / Math.PI;
    return (brng + 360) % 360;
}
