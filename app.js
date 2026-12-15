// Variables globales
let userLat = null;
let userLon = null;
let userAlt = null;
let deviceHeading = 0; // Hacia dónde apunta el móvil (0=Norte, 90=Este)

// Elementos de la pantalla
const video = document.getElementById('camera');
const locationDiv = document.getElementById('location');
const compassDiv = document.getElementById('compass');
const poisDiv = document.getElementById('pois');
const startBtn = document.getElementById('start-btn');

// 1. INICIAR TODO AL PULSAR EL BOTÓN (necesario para permisos en móviles)
startBtn.addEventListener('click', async () => {
    startBtn.style.display = 'none'; // Ocultar botón
    
    // Iniciar cámara
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: 'environment' } // Cámara trasera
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
                fetchNearbyPOIs(); // Buscar montañas cuando tengamos GPS
            },
            (err) => alert('Error GPS: ' + err.message),
            { enableHighAccuracy: true }
        );
    }

    // Iniciar Brújula (Orientación del dispositivo)
    if (window.DeviceOrientationEvent) {
        window.addEventListener('deviceorientation', (event) => {
            // alpha es el giro en grados (0=Norte, 90=Este, etc.)
            if (event.alpha !== null) {
                deviceHeading = 360 - event.alpha; // Ajuste para que 0 sea Norte
                updateCompassDisplay();
            }
        });
    }
});

// 2. MOSTRAR DATOS EN PANTALLA
function updateLocationDisplay() {
    locationDiv.innerHTML = `📍 ${userLat.toFixed(5)}, ${userLon.toFixed(5)}<br>Alt: ${userAlt.toFixed(0)}m`;
}

function updateCompassDisplay() {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const index = Math.round(deviceHeading / 45) % 8;
    compassDiv.innerHTML = `🧭 ${deviceHeading.toFixed(0)}° ${directions[index]}`;
}

// 3. BUSCAR LUGARES CERCANOS (Montañas, Lagos, Picos)
// Usamos la API Overpass de OpenStreetMap (gratuita)
async function fetchNearbyPOIs() {
    if (!userLat || !userLon) return;
    
    // Buscamos en un radio de 20km: picos, montañas, lagos, ciudades
    const query = `
        [out:json][timeout:25];
        (
            node["natural"="peak"](around:20000,${userLat},${userLon});
            node["natural"="volcano"](around:20000,${userLat},${userLon});
            node["place"="city"](around:20000,${userLat},${userLon});
            node["place"="town"](around:20000,${userLat},${userLon});
            node["natural"="water"](around:20000,${userLat},${userLon});
        );
        out body;
    `;
    
    const url = 'https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(query);
    
    try {
        const response = await fetch(url);
        const data = await response.json();
        displayPOIs(data.elements);
    } catch (err) {
        poisDiv.innerHTML = 'Error cargando lugares';
    }
}

// 4. CALCULAR DIRECCIÓN Y MOSTRAR
function displayPOIs(pois) {
    if (pois.length === 0) {
        poisDiv.innerHTML = 'No se encontraron lugares en 20km';
        return;
    }
    
    let html = '<strong>Lugares cercanos:</strong><br>';
    
    pois.forEach(poi => {
        if (!poi.lat || !poi.lon || !poi.tags || !poi.tags.name) return;
        
        const distance = calculateDistance(userLat, userLon, poi.lat, poi.lon);
        const bearing = calculateBearing(userLat, userLon, poi.lat, poi.lon);
        
        // ¿Está a la izquierda, derecha o al frente?
        let relativePos = '';
        let diff = bearing - deviceHeading;
        if (diff < -180) diff += 360;
        if (diff > 180) diff -= 360;
        
        if (Math.abs(diff) < 15) relativePos = '⬆️ AL FRENTE';
        else if (diff > 15 && diff < 90) relativePos = '➡️ Derecha';
        else if (diff < -15 && diff > -90) relativePos = '⬅️ Izquierda';
        else relativePos = '⬇️ Detrás';
        
        html += `<br>${poi.tags.name}: ${distance.toFixed(1)}km ${relativePos}`;
    });
    
    poisDiv.innerHTML = html;
}

// Fórmulas matemáticas (Haversine y Bearing)
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radio Tierra km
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
