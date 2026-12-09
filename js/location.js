/* Home city + search radius (manual, stored on this device only). */
(function () {
  "use strict";
  var KEY = "weclub_v3_homeLocation";
  var RADII = [5, 10, 20, 50];
  var CITIES = [
    { name: "Cebu City", lat: 10.3157, lng: 123.8854 },
    { name: "Mandaue City", lat: 10.3236, lng: 123.9223 },
    { name: "Lapu-Lapu City", lat: 10.3103, lng: 123.9494 },
    { name: "Consolacion", lat: 10.3768, lng: 123.9581 },
    { name: "Talisay City", lat: 10.2447, lng: 123.8494 },
    { name: "Minglanilla", lat: 10.2456, lng: 123.7961 },
    { name: "Liloan", lat: 10.4006, lng: 123.9953 },
    { name: "Naga City", lat: 10.2086, lng: 123.7581 }
  ];

  function cities() { return CITIES.slice(); }
  function find(name) { return CITIES.filter(function (c) { return c.name === name; })[0] || null; }

  function get() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || "null");
      var c = v && find(v.city);
      return c ? { city: c.name, lat: c.lat, lng: c.lng, radiusKm: RADII.indexOf(v.radiusKm) >= 0 ? v.radiusKm : 20 } : null;
    } catch (e) { return null; }
  }
  function set(city, radiusKm) {
    if (!find(city)) throw new Error("Pick a city from the list.");
    var r = RADII.indexOf(Number(radiusKm)) >= 0 ? Number(radiusKm) : 20;
    localStorage.setItem(KEY, JSON.stringify({ city: city, radiusKm: r }));
    return get();
  }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }

  function distanceKm(a, b) {
    var rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  window.WeClubLocation = { get: get, set: set, clear: clear, cities: cities, radii: RADII, distanceKm: distanceKm };
})();
