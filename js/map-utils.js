/* =========================================================
   WeClub Web App - Discover map helpers
   Pure helpers so duplicate/nearby venue grouping can be tested
   without a live Leaflet map or tile server.
   ========================================================= */
(function () {
  "use strict";

  // The verified default centre used by the existing Discover map.
  const DEFAULT_CENTER = { lat: 10.3157, lng: 123.8854, zoom: 12 };

  function toCoord(value) {
    if (value === null || value === undefined || value === "") return NaN;
    const num = Number(value);
    return Number.isFinite(num) ? num : NaN;
  }

  /* Group meets whose coordinates fall in the same small grid cell.
     The returned marker sits at the average of the grouped meetings, so
     real coordinates are preserved rather than nudged apart arbitrarily.
     precision is in degrees; 0.0015 is roughly 150 metres near Cebu. */
  function groupMeetsByLocation(meets, precision) {
    const step = Number(precision) > 0 ? Number(precision) : 0.0015;
    const buckets = new Map();

    (meets || []).forEach((meet) => {
      if (!meet) return;
      const lat = toCoord(meet.lat);
      const lng = toCoord(meet.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const key =
        (Math.round(lat / step) * step).toFixed(5) +
        "," +
        (Math.round(lng / step) * step).toFixed(5);
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { key, lat: 0, lng: 0, meets: [], names: new Set() };
        buckets.set(key, bucket);
      }
      bucket.lat += lat;
      bucket.lng += lng;
      bucket.meets.push(meet);
      const name = meet.venueName || meet.venue || meet.location;
      if (name) bucket.names.add(name);
    });

    return Array.from(buckets.values()).map((bucket) => ({
      key: bucket.key,
      lat: bucket.lat / bucket.meets.length,
      lng: bucket.lng / bucket.meets.length,
      meets: bucket.meets,
      names: Array.from(bucket.names)
    }));
  }

  window.WeClubMap = { DEFAULT_CENTER, groupMeetsByLocation };
})();
