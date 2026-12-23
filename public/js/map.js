// ===== Map helpers (Leaflet + OSRM routing) =====
const MapHelper = {
  DEFAULT_CENTER: [19.0760, 72.8777],
  OSRM_BASE: "https://router.project-osrm.org/route/v1/driving",

  // Fetch driving route from OSRM
  // Returns { distance (km), duration (min), geometry (array of [lat,lng]) } or null
  async fetchRoute(from, to) {
    try {
      const url = `${this.OSRM_BASE}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      if (!data.routes || data.routes.length === 0) return null;
      const r = data.routes[0];
      // GeoJSON coords are [lng, lat] → flip to [lat, lng] for Leaflet
      const coords = r.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      return {
        distanceKm: r.distance / 1000,
        durationMin: Math.round(r.duration / 60),
        geometry: coords
      };
    } catch (e) {
      console.warn("OSRM route failed:", e);
      return null;
    }
  },

  // Delivery address map (checkout)
  createDeliveryMap(containerId, onPinCallback) {
    const map = L.map(containerId).setView(this.DEFAULT_CENTER, 13);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(map);

    if (typeof RESTAURANTS !== "undefined" && Array.isArray(RESTAURANTS)) {
      RESTAURANTS.forEach(r => {
        L.marker([r.lat, r.lng])
          .addTo(map)
          .bindPopup(`<strong>${r.name}</strong><br/>${(r.cuisines || []).join(", ")}`);
      });
    }

    let userMarker = null;

    function placeUserPin(lat, lng) {
      if (userMarker) {
        userMarker.setLatLng([lat, lng]);
      } else {
        userMarker = L.marker([lat, lng], {
          icon: L.divIcon({
            className: "user-pin",
            html: '<i class="fas fa-map-pin" style="color:#e23744;font-size:28px;"></i>',
            iconSize: [30, 30]
          })
        }).addTo(map);
      }
    }

    map.on("click", (e) => {
      const { lat, lng } = e.latlng;
      placeUserPin(lat, lng);
      if (onPinCallback) onPinCallback(lat, lng);
    });

    return {
      map,
      setUserLocation(lat, lng) {
        placeUserPin(lat, lng);
        map.setView([lat, lng], 14);
      },
      getUserLocation() {
        return userMarker ? userMarker.getLatLng() : null;
      }
    };
  },

  // Live order tracking map with real route
  createTrackingMap(containerId, restaurant, deliveryLat, deliveryLng) {
    const map = L.map(containerId).setView([restaurant.lat, restaurant.lng], 13);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(map);

    // Restaurant pin
    L.marker([restaurant.lat, restaurant.lng], {
      icon: L.divIcon({
        className: "rest-pin",
        html: '<i class="fas fa-store" style="color:#e23744;font-size:24px;"></i>',
        iconSize: [28, 28]
      })
    }).addTo(map).bindPopup(`<strong>${restaurant.name}</strong><br/>Restaurant`);

    // Delivery pin
    L.marker([deliveryLat, deliveryLng], {
      icon: L.divIcon({
        className: "home-pin",
        html: '<i class="fas fa-home" style="color:#16a34a;font-size:24px;"></i>',
        iconSize: [28, 28]
      })
    }).addTo(map).bindPopup("<strong>Your location</strong><br/>Delivery address");

    // Rider marker
    const riderIcon = L.divIcon({
      className: "rider-pin",
      html: '<i class="fas fa-motorcycle" style="color:#1e293b;font-size:26px;"></i>',
      iconSize: [30, 30]
    });
    const riderMarker = L.marker([restaurant.lat, restaurant.lng], { icon: riderIcon })
      .addTo(map)
      .bindPopup("<strong>Delivery Partner</strong>");

    // Fit bounds initially
    const bounds = L.latLngBounds(
      [restaurant.lat, restaurant.lng],
      [deliveryLat, deliveryLng]
    );
    map.fitBounds(bounds.pad(0.3));

    // Route polyline (will be populated by setRoute)
    let routeLine = null;

    // Fallback simulated rider animation
    let progress = 0;
    const totalSteps = 60;
    let animating = false;

    const moveRider = () => {
      if (!animating) return;
      progress += 1;
      const t = Math.min(progress / totalSteps, 1);
      const lat = restaurant.lat + (deliveryLat - restaurant.lat) * t;
      const lng = restaurant.lng + (deliveryLng - restaurant.lng) * t;
      riderMarker.setLatLng([lat, lng]);
      if (t < 1) {
        requestAnimationFrame(moveRider);
      }
    };

    return {
      map,
      startRider() {
        if (animating) return;
        animating = true;
        progress = 0;
        requestAnimationFrame(moveRider);
      },
      stopRider() {
        animating = false;
        progress = totalSteps;
      },
      setRiderLocation(lat, lng) {
        animating = false;
        riderMarker.setLatLng([lat, lng]);
      },

      // Draw the driving route + return ETA
      async loadRoute() {
        const route = await MapHelper.fetchRoute(
          { lat: restaurant.lat, lng: restaurant.lng },
          { lat: deliveryLat, lng: deliveryLng }
        );
        if (!route) {
          // Fallback to straight line
          if (!routeLine) {
            routeLine = L.polyline(
              [[restaurant.lat, restaurant.lng], [deliveryLat, deliveryLng]],
              { color: "#e23744", weight: 4, opacity: 0.65, dashArray: "8 8" }
            ).addTo(map);
          }
          // Straight-line distance
          const dLat = deliveryLat - restaurant.lat;
          const dLng = deliveryLng - restaurant.lng;
          const straightKm = Math.sqrt(dLat * dLat + dLng * dLng) * 111;
          return {
            distanceKm: +straightKm.toFixed(1),
            durationMin: Math.round(straightKm * 2.5 + 5),
            isFallback: true
          };
        }

        // Draw actual route
        if (routeLine) map.removeLayer(routeLine);
        routeLine = L.polyline(route.geometry, {
          color: "#e23744",
          weight: 5,
          opacity: 0.85,
          lineJoin: "round"
        }).addTo(map);

        // Fit bounds to route
        map.fitBounds(routeLine.getBounds().pad(0.15));

        return route;
      },

      // Clear route (when modal closes)
      clearRoute() {
        if (routeLine) {
          map.removeLayer(routeLine);
          routeLine = null;
        }
      }
    };
  }
};