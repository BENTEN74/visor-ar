// Variables globales
let userLat = null;
let userLon = null;
let userAlt = null;
let deviceHeading = 0;
let lastHeading = 0;

// Elementos
const video = document.getElementById('camera');
const locationDiv = document.getElementById('location');
const compassDiv = document.getElementById('compass');
const poisDiv = document.getElementById('pois');
const startBtn = document.getElementById('start-btn');
const compassBtn = document.getElementById('compass-btn');

// 1. BOTÓN PRINCIPAL (Cámara + GPS)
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

    // Mostrar botón de brújula (necesario para iOS)
    compassBtn.style.display = 'block';
});

// 2. BOTÓN BRÚJULA (Separado para iOS)
compassBtn.addEventListener('click', async () => {
    // Ocultar botón
    compassBtn.style.display = 'none';
    
    // Detectar si es iOS (necesita permiso especial)
    if (typeof DeviceOrientationEvent !== 'undefined' && 
        typeof DeviceOrientationEvent.requestPermission === 'function') {
        
        try {
            // ESTO ES CLAVE: Solo funciona dentro de un "click" del usuario
            const permission = await DeviceOrientationEvent.requestPermission();
            
            if (permission === 'granted') {
                window.addEventListener('deviceorientation', handleOrientation, true);
                compassDiv.innerHTML = '🧭 Brújula activada. Mueve el móvil.';
            } else {
                compassDiv.innerHTML = '🧭 Permiso denegado. Ve a Ajustes > Safari y activa "Movimiento y orientación".';
            }
        } catch (err) {
            compassDiv.innerHTML = '🧭 Error: ' + err.message;
        }
    } else {
        // Android - no necesita permiso especial
        window.addEventListener('deviceorientationabsolute', handleOrientation, true);
        window.addEventListener('deviceorientation', handleOrientation, true);
        compassDiv.innerHTML = '🧭 Brújula activada (Android).';
    }
});

// Manejador de orientación
function handleOrientation(event) {
    let heading = null;
    
    // iOS usa webkitCompassHeading
    if (event.webkitCompassHeading !== undefined) {
        heading = event.webkitCompassHeading;
    } 
    // Android usa alpha (invertido)
    else if (event.alpha !== null && event.alpha !== undefined) {
        heading = 360 - event.alpha;
    }
    
    if (heading !== null && !isNaN(heading)) {
        // Suavizar movimientos
        deviceHeading = (heading + lastHeading) / 2;
        lastHeading = heading;
        updateCompassDisplay();
    }
}

// Mostrar datos
function updateLocationDisplay() {
    locationDiv.innerHTML = `📍 ${userLat.toFixed(5)}, ${userLon.toFixed(5)}<br>Alt: ${userAlt.toFixed(0)}m`;
}

function updateCompassDisplay() {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const index = Math.round(deviceHeading / 45) % 8;
    compassDiv.innerHTML = `🧭 ${deviceHeading.toFixed(0)}° ${directions[index]}`;
}

// Buscar lugares usando Wikidata (más estable que Overpass)
async function fetchNearbyPOIs() {
    if (!userLat || !userLon) return;
    
    poisDiv.innerHTML = 'Buscando lugares...';
    
    // Consulta SPARQL a Wikidata: busca montañas, lagos y ciudades en un radio de 20km
    // Usamos el servicio "Around" de Wikidata
    const sparqlQuery = `
        SELECT ?place ?placeLabel ?location ?type WHERE {
            ?place wdt:P625 ?location.
            ?place wdt:P31/wdt:P279* ?type.
            
            # Tipos: montaña (Q8502), lago (Q23397), ciudad (Q515), pueblo (Q486972)
            VALUES ?type { wd:Q8502 wd:Q23397 wd:Q515 wd:Q486972 wd:Q4611891 }
            
            # Filtro por distancia (20km)
            SERVICE wikibase:around {
                ?place wdt:P625 ?location.
                bd:serviceParam wikibase:center "Point(${userLon} ${userLat})"^^geo:wktLiteral.
                bd:serviceParam wikibase:radius "20".
            }
            
            SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
        }
        LIMIT 15
    `;
    
    const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparqlQuery);
    
    try {
        const response = await fetch(url, {
            headers: {
                'Accept': 'application/sparql-results+json',
                'User-Agent': 'VisorAR-MVP/1.0' // Wikidata requiere identificación
            }
        });
        
        if (!response.ok) throw new Error('HTTP ' + response.status);
        
        const data = await response.json();
        
        // Convertir resultados de Wikidata al formato que usamos
        const pois = data.results.bindings.map(binding => {
            // Extraer lat/lon del formato "Point(lon lat)"
            const coords = binding.location.value.match(/Point\(([^ ]+) ([^)]+)\)/);
            if (!coords) return null;
            
            return {
                lat: parseFloat(coords[2]),
                lon: parseFloat(coords[1]),
                tags: {
                    name: binding.placeLabel.value,
                    natural: binding.type.value.includes('Q8502') ? 'peak' : 
                             binding.type.value.includes('Q23397') ? 'water' : null,
                    place: binding.type.value.includes('Q515') ? 'city' : 
                           binding.type.value.includes('Q486972') ? 'town' : null
                }
            };
        }).filter(p => p !== null);
        
        displayPOIs(pois);
        
    } catch (err) {
        console.error('Error Wikidata:', err);
        // Si también falla, mostrar coordenadas manualmente
        poisDiv.innerHTML = '❌ Error cargando lugares. Verifica tu conexión a internet.';
    }
}fetchNearbyPOIs() {
    if (!userLat || !userLon) return;
    
    poisDiv.innerHTML = 'Buscando lugares...';
    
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
            break;
            
        } catch (err) {
            console.log('Falló ' + url);
        }
    }
    
    if (!success) {
        poisDiv.innerHTML = '❌ Error de conexión. Intenta recargar.';
    }
}

function displayPOIs(pois) {
    if (!pois || pois.length === 0) {
        poisDiv.innerHTML = 'No hay lugares catalogados en 15km';
        return;
    }
    
    const poisWithDist = pois.map(poi => {
        const dist = calculateDistance(userLat, userLon, poi.lat, poi.lon);
        return { ...poi, distance: dist };
    }).sort((a, b) => a.distance - b.distance);
    
    let html = '<strong>Lugares cercanos:</strong><br>';
    
    poisWithDist.slice(0, 10).forEach(poi => {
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
