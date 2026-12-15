// Variables globales
let userLat = null;
let userLon = null;
let userAlt = null;
let deviceHeading = 0;
let lastHeading = 0; // Para suavizar movimientos

// Elementos
const video = document.getElementById('camera');
const locationDiv = document.getElementById('location');
const compassDiv = document.getElementById('compass');
const poisDiv = document.getElementById('pois');
const startBtn = document.getElementById('start-btn');

// 1. INICIAR
startBtn.addEventListener('click', async () => {
    startBtn.style.display = 'none';
    
    // Cámara
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: 'environment' } 
        });
        video.srcObject = stream;
    } catch (err) {
        alert('Error cámara: ' + err.message);
    }

    // GPS
    if ('geolocation' in navigator) {
        navigator.geolocation.watchPosition(
            (position) => {
                userLat = position.coords.latitude;
                userLon = position.coords.longitude;
                userAlt = position.coords.altitude || 0;
                updateLocationDisplay();
                fetchNearbyPOIs();
            },
            (err) => alert('Error GPS: ' + err.message),
            { enableHighAccuracy: true }
        );
    }

    // BRÚJULA - Versión mejorada para iOS y Android
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        // iOS 13+ necesita permiso explícito
        try {
            const permission = await DeviceOrientationEvent.requestPermission();
            if (permission === 'granted') {
                window.addEventListener('deviceorientation', handleOrientation, true);
            } else {
                compassDiv.innerHTML = '🧭 Permiso denegado. Activa "Movimiento y orientación" en Ajustes > Safari > Privacidad y seguridad.';
            }
        } catch (err) {
            compassDiv.innerHTML = '🧭 Error: ' + err.message;
        }
    } else {
        // Android y navegadores antiguos
        window.addEventListener('deviceorientationabsolute', handleOrientation, true);
        window.addEventListener('deviceorientation', handleOrientation, true);
    }
});

// Manejador de orientación separado
function handleOrientation(event) {
    let heading = null;
    
    // Para Android con brújula absoluta
    if (event.webkitCompassHeading !== undefined) {
        // iOS usa webkitCompassHeading (ya es el heading correcto)
        heading = event.webkitCompassHeading;
    } else if (event.alpha !== null) {
        // Android usa alpha, pero hay que invertirlo
        heading = 360 - event.alpha;
    }
    
    if (heading !== null && !isNaN(heading)) {
        // Suavizar el movimiento (evita saltos bruscos)
        deviceHeading = (heading + lastHeading) / 2;
        lastHeading = heading;
        updateCompassDisplay();
    }
}

// 2. MOSTRAR DATOS
function updateLocationDisplay() {
    locationDiv.innerHTML = `📍 ${userLat.toFixed(5)}, ${userLon.toFixed(5)}<br>Alt: ${userAlt.toFixed(0)}m`;
}

function updateCompassDisplay() {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const index = Math.round(deviceHeading / 45) % 8;
    compassDiv.innerHTML = `🧭 ${deviceHeading.toFixed(0)}° ${directions[index]}`;
}

// 3. BUSCAR LUGARES - API alternativa más estable
async function fetchNearbyPOIs() {
    if (!userLat || !userLon) return;
    
    poisDiv.innerHTML = 'Buscando lugares...';
    
    // Usamos Overpass API con fallback a otra instancia si falla
    const query = `
        [out:json][timeout:25];
        (
            node["natural"="peak"](around:15000,${userLat},${userLon});
            node["natural"="volcano"](around:15000,${userLat},${userLon});
            node["place"="city"](around:15000,${userLat},${userLon});
            node["place"="town"](around:15000,${userLat},${userLon});
        );
        out body 20;
    `;
    
    const urls = [
        'https://overpass-api.de/api/interpreter',
        'https://overpass.kumi.systems/api/interpreter'
    ];
    
    let success = false;
    
    for (let url of urls) {
        try {
            const response = await fetch(url, {
                method: 'POST',
                body: 'data=' + encodeURIComponent(query),
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                }
            });
            
            if (!response.ok) throw new Error('HTTP ' + response.status);
            
            const data = await response.json();
            displayPOIs(data.elements);
            success = true;
            break; // Si funciona, salimos del bucle
            
        } catch (err) {
            console.log('Falló ' + url + ', probando siguiente...');
        }
    }
    
    if (!success) {
        poisDiv.innerHTML = '❌ Error de conexión con OpenStreetMap. Intenta recargar.';
    }
}

// 4. MOSTRAR LISTA
function displayPOIs(pois) {
    if (!pois || pois.length === 0) {
        poisDiv.innerHTML = 'No hay lugares catalogados en 15km';
        return;
    }
    
    // Ordenar por distancia
    const poisWithDist = pois.map(poi => {
        const dist = calculateDistance(userLat, userLon, poi.lat, poi.lon);
        return { ...poi, distance: dist };
    }).sort((a, b) => a.distance - b.distance);
    
    let html = '<strong>Lugares cercanos:</strong><br>';
    
    poisWithDist.slice(0, 10).forEach(poi => { // Mostrar solo los 10 más cercanos
        if (!poi.tags || !poi.tags.name) return;
        
        const bearing = calculateBearing(userLat, userLon, poi.lat, poi.lon);
        let diff = bearing - deviceHeading;
        if (diff < -180) diff += 360;
        if (diff > 180) diff -= 360;
        
        let arrow = '•';
        if (Math.abs(diff) < 20) arrow = '⬆️';
        else if (diff > 20 && diff < 90) arrow = '➡️';
        else if (diff < -20 && diff > -90) arrow = '⬅️';
        else if (Math.abs(diff) > 160) arrow = '⬇️';
        
        const type = poi.tags.natural === 'peak' ? '⛰️' : 
                     poi.tags.natural === 'volcano' ? '🌋' : 
                     poi.tags.place === 'city' ? '🏙️' : '🏘️';
        
        html += `<br>${type} ${poi.tags.name}: ${poi.distance.toFixed(1)}km ${arrow}`;
    });
    
    poisDiv.innerHTML = html;
}

// Fórmulas matemáticas
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

function calculateBearing(lat1, lon1, lat2, lon2) {
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const y = Math.sin(dLon) * Math.cos(lat2 * Math.PI/180);
    const x = Math.cos(lat1 * Math.PI/180) * Math.sin(lat2 * Math.PI/180) -
              Math.sin(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) * Math.cos(dLon);
    let brng = Math.atan2(y, x) * 180 / Math.PI;
    return (brng + 360) % 360;
}
