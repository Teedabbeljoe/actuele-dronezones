/*
 * Time and geometry helpers for UAS geozones in ED-269 (and ED-318-like) JSON.
 * Works in the browser (window.Zones) and in Node (module.exports) for testing.
 * All times are handled in UTC, as ED-269 prescribes.
 */
(function (root) {
  "use strict";

  var DAY_MS = 86400000;
  var DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  var MAX_SCHEDULE_DAYS = 400; // safety cap when expanding weekly schedules

  function parseDate(v) {
    if (!v) return null;
    var t = Date.parse(v);
    return isNaN(t) ? null : t;
  }

  // "HH:MM" or "HH:MM:SS" (optionally with Z) -> ms since midnight
  function parseTime(v) {
    if (!v) return null;
    var m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v));
    if (!m) return null;
    return ((+m[1] * 60 + +m[2]) * 60 + (+m[3] || 0)) * 1000;
  }

  function toArray(v) {
    if (v == null) return [];
    return Array.isArray(v) ? v : [v];
  }

  // Bring ED-269 / ED-318 / GeoJSON-wrapped features into one shape.
  function normalizeFeature(f) {
    var p = f.properties && typeof f.properties === "object" ? f.properties : {};
    var g = function (k) { return f[k] !== undefined ? f[k] : p[k]; };
    return {
      raw: f,
      id: g("identifier") || g("id") || null,
      name: g("name") || g("identifier") || "(naamloos)",
      country: g("country") || null,
      type: g("type") || null,
      restriction: g("restriction") || "UNKNOWN",
      reason: toArray(g("reason")),
      otherReasonInfo: g("otherReasonInfo") || null,
      message: g("message") || null,
      restrictionConditions: toArray(g("restrictionConditions")),
      zoneAuthority: toArray(g("zoneAuthority")),
      applicability: toArray(g("applicability") || g("limitedApplicability")),
      geometry: f.geometry
    };
  }

  function extractFeatures(json) {
    var list = Array.isArray(json) ? json : (json.features || json.UASZoneList || json.zones || []);
    return list.map(normalizeFeature);
  }

  function clip(a, b, from, to) {
    var s = Math.max(a, from), e = Math.min(b, to);
    return s < e ? [s, e] : null;
  }

  /*
   * Active intervals [start, end] (ms) of a zone inside the window [from, to].
   * Returns { permanent: bool, intervals: [[s,e],...] } sorted and merged.
   */
  function activeIntervals(zone, from, to) {
    var apps = zone.applicability;
    if (!apps.length) return { permanent: true, intervals: [[from, to]] };

    var out = [];
    var permanent = false;
    apps.forEach(function (a) {
      var start = parseDate(a.startDateTime);
      var end = parseDate(a.endDateTime);
      var sched = toArray(a.schedule);
      var isPerm = String(a.permanent || "").toUpperCase() === "YES";
      if (isPerm && start == null && end == null && !sched.length) permanent = true;

      var s0 = start == null ? -Infinity : start;
      var e0 = end == null ? Infinity : end;
      var ws = Math.max(from, s0), we = Math.min(to, e0);
      if (ws >= we) return;

      if (!sched.length) { out.push([ws, we]); return; }

      // Expand each schedule entry day by day (start one day early for overnight slots).
      var day0 = Math.floor(ws / DAY_MS) * DAY_MS - DAY_MS;
      var nDays = Math.min(Math.ceil((we - day0) / DAY_MS) + 1, MAX_SCHEDULE_DAYS);
      sched.forEach(function (sc) {
        var days = toArray(sc.day).map(function (d) { return String(d).toUpperCase(); });
        var any = !days.length || days.indexOf("ANY") >= 0;
        var st = parseTime(sc.startTime); if (st == null) st = 0;
        var et = parseTime(sc.endTime); if (et == null) et = DAY_MS;
        var dur = et > st ? et - st : et + DAY_MS - st; // overnight if end <= start
        // startEvent/endEvent (sunrise/sunset) are not modelled: treat as whole day.
        if (sc.startEvent || sc.endEvent) { st = 0; dur = DAY_MS; }
        for (var i = 0; i < nDays; i++) {
          var d = day0 + i * DAY_MS;
          if (!any && days.indexOf(DAYS[new Date(d).getUTCDay()]) < 0) continue;
          var iv = clip(d + st, d + st + dur, ws, we);
          if (iv) out.push(iv);
        }
      });
    });

    out.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [];
    out.forEach(function (iv) {
      var last = merged[merged.length - 1];
      if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
      else merged.push([iv[0], iv[1]]);
    });
    // Zone that is open-ended over the whole window without schedule counts as permanent.
    if (!permanent && merged.length === 1 && merged[0][0] === from && merged[0][1] === to) {
      permanent = apps.every(function (a) {
        return !toArray(a.schedule).length && parseDate(a.endDateTime) == null;
      });
    }
    return { permanent: permanent, intervals: merged };
  }

  /*
   * Classify zone for the view: "active" (active at `now`), "upcoming"
   * (becomes active before `until`), or null (not relevant in this window).
   */
  function classify(zone, now, until) {
    var r = activeIntervals(zone, now, until);
    if (!r.intervals.length) return null;
    var activeNow = r.intervals[0][0] <= now;
    return {
      status: activeNow ? "active" : "upcoming",
      permanent: r.permanent,
      intervals: r.intervals,
      nextStart: r.intervals[0][0],
      currentEnd: activeNow ? r.intervals[0][1] : null
    };
  }

  // Circle polygon approximation, [lon,lat] center, radius in metres -> [[lat,lng],...]
  function circleToLatLngs(center, radius, steps) {
    steps = steps || 64;
    var lat = center[1] * Math.PI / 180, lon = center[0] * Math.PI / 180;
    var d = radius / 6371008.8, pts = [];
    for (var i = 0; i < steps; i++) {
      var b = 2 * Math.PI * i / steps;
      var la = Math.asin(Math.sin(lat) * Math.cos(d) + Math.cos(lat) * Math.sin(d) * Math.cos(b));
      var lo = lon + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat), Math.cos(d) - Math.sin(lat) * Math.sin(la));
      pts.push([la * 180 / Math.PI, lo * 180 / Math.PI]);
    }
    return pts;
  }

  function ringToLatLngs(ring) {
    return ring.map(function (c) { return [c[1], c[0]]; });
  }

  /*
   * Returns a list of shapes: { latlngs: [[ [lat,lng]... ] ...] (polygon rings),
   * lower, upper, lowerRef, upperRef, uom }.
   */
  function shapes(zone) {
    var geoms = toArray(zone.geometry);
    var res = [];
    geoms.forEach(function (g) {
      if (!g) return;
      var hp = g.horizontalProjection || g;
      var t = String(hp.type || "").toLowerCase();
      var rings = [];
      if (t === "polygon") rings = [hp.coordinates.map(ringToLatLngs)];
      else if (t === "multipolygon") rings = hp.coordinates.map(function (p) { return p.map(ringToLatLngs); });
      else if (t === "circle") {
        var c = hp.center || hp.coordinates;
        var r = hp.radius != null ? hp.radius : (hp.properties && hp.properties.radius);
        if (c && r != null) rings = [[circleToLatLngs(c, +r)]];
      } else if (t === "point" && g.properties && g.properties.radius) {
        rings = [[circleToLatLngs(hp.coordinates, +g.properties.radius)]];
      }
      rings.forEach(function (poly) {
        res.push({
          latlngs: poly,
          lower: g.lowerLimit, upper: g.upperLimit,
          lowerRef: g.lowerVerticalReference, upperRef: g.upperVerticalReference,
          uom: g.uomDimensions || g.uom || "M"
        });
      });
    });
    return res;
  }

  var api = {
    extractFeatures: extractFeatures,
    normalizeFeature: normalizeFeature,
    activeIntervals: activeIntervals,
    classify: classify,
    shapes: shapes,
    DAY_MS: DAY_MS
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Zones = api;
})(this);
