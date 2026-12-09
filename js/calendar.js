/* =========================================================
   WeClub Web App - Share link + calendar (.ics) helpers
   Pure functions (no DOM) used by the Meet Hub and unit tests.
   ========================================================= */

(function () {
  "use strict";

  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const DEFAULT_MINUTES = 120;

  function parseClock(text) {
    const m = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(String(text || ""));
    if (!m) return null;
    let h = Number(m[1]) % 12;
    if (/pm/i.test(m[3])) h += 12;
    return { h, min: Number(m[2] || 0) };
  }

  function validDate(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  /* Works out { start, end } for a meet. Real meets carry startsAt/endsAt;
     demo meets only carry dateId ("d3" = today + 3 days) or "Nov 13" plus a
     "6:00 PM – 9:00 PM" time string. Returns null when nothing can be parsed. */
  function meetWindow(meet, now) {
    const m = meet || {};
    const today = now ? new Date(now) : new Date();
    let start = validDate(m.startsAt);
    let end = validDate(m.endsAt);

    if (!start) {
      const parts = String(m.time || m.timeLabel || "").split(/\s*[–-]\s*/);
      const startClock = parseClock(parts[0]) || parseClock(m.timeGroup);
      if (!startClock) return null;
      let day = null;
      const rel = /^d(\d+)$/.exec(String(m.dateId || ""));
      if (rel) {
        day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + Number(rel[1]));
      } else {
        const dm = /([A-Za-z]{3})[a-z]*\s+(\d{1,2})/.exec(String(m.dateLabel || ""));
        const mi = dm ? MONTHS.indexOf(dm[1].toLowerCase()) : -1;
        if (mi < 0) return null;
        day = new Date(today.getFullYear(), mi, Number(dm[2]));
        // "Nov 13" seen in December means last month, not next year.
        if (day.getTime() - today.getTime() > 183 * 86400000) day.setFullYear(day.getFullYear() - 1);
      }
      start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), startClock.h, startClock.min);
      const endClock = parts[1] ? parseClock(parts[1]) : null;
      if (endClock) {
        end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), endClock.h, endClock.min);
        if (end <= start) end = new Date(end.getTime() + 86400000);
      }
    }
    if (!end || end <= start) end = new Date(start.getTime() + DEFAULT_MINUTES * 60000);
    return { start, end };
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function icsStamp(d) {
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + "T" +
      pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + "Z";
  }

  function icsEscape(text) {
    return String(text == null ? "" : text)
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  /* RFC 5545 requires lines of at most 75 octets; fold longer ones. */
  function fold(line) {
    if (line.length <= 73) return line;
    const out = [];
    let rest = line;
    out.push(rest.slice(0, 73));
    rest = rest.slice(73);
    while (rest.length) {
      out.push(" " + rest.slice(0, 72));
      rest = rest.slice(72);
    }
    return out.join("\r\n");
  }

  /* Returns an .ics string, or "" when the meet has no usable date. */
  function buildIcs(meet, shareUrl, now) {
    const win = meetWindow(meet, now);
    if (!win) return "";
    const m = meet || {};
    const where = [m.venue, m.location].filter(Boolean).join(", ");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//WeClub//Meets//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      "UID:" + icsEscape(String(m.id || "meet") + "@weclub"),
      "DTSTAMP:" + icsStamp(now ? new Date(now) : new Date()),
      "DTSTART:" + icsStamp(win.start),
      "DTEND:" + icsStamp(win.end),
      "SUMMARY:" + icsEscape(m.title || "WeClub meet"),
      where ? "LOCATION:" + icsEscape(where) : "",
      "DESCRIPTION:" + icsEscape([m.description, shareUrl].filter(Boolean).join("\n")),
      shareUrl ? "URL:" + shareUrl : "",
      "END:VEVENT",
      "END:VCALENDAR"
    ].filter(Boolean);
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  /* Deep link that discover.html already understands (?meet=<id>). */
  function meetShareUrl(meet, pageUrl) {
    const id = meet && meet.id;
    if (!id) return "";
    const url = new URL("discover.html", pageUrl || (typeof location !== "undefined" ? location.href : "http://localhost/"));
    url.search = "";
    url.hash = "";
    url.searchParams.set("meet", id);
    return url.toString();
  }

  /* Joined meets starting within the next `hours` (default 24h), soonest first.
     A meet that began less than an hour ago still counts as "Happening now". */
  function upcomingReminders(meets, now, hours) {
    const ref = (now ? new Date(now) : new Date()).getTime();
    const horizon = ref + (hours || 24) * 3600000;
    return (meets || [])
      .filter((m) => m && m.isJoined && String(m.status || "open").toLowerCase() !== "cancelled")
      .map((m) => {
        const win = meetWindow(m, now);
        if (!win) return null;
        const start = win.start.getTime();
        if (start > horizon || win.end.getTime() < ref) return null;
        const minutes = Math.round((start - ref) / 60000);
        let label;
        if (minutes <= 0) label = "Happening now";
        else if (minutes < 60) label = "Starts in " + minutes + " min";
        else label = "Starts in " + Math.round(minutes / 60) + " h";
        return { meet: m, minutes, label };
      })
      .filter(Boolean)
      .sort((a, b) => a.minutes - b.minutes);
  }

  /* Which reminders are due for a joined player right now. Mirrors the
     send_meet_reminders() database function (migration 0024):
     start_24h (24 h to 2 h before), start_2h (within 2 h), kudos_closing
     (the last 2 h of the 24 h kudos window after the meet ends). */
  function reminderKinds(meet, now) {
    const win = meetWindow(meet, now);
    if (!win || !meet || !meet.isJoined) return [];
    const status = String(meet.status || "").toLowerCase();
    if (status === "cancelled" || status === "canceled") return [];
    const ref = (now ? new Date(now) : new Date()).getTime();
    const HOUR = 3600000;
    const out = [];
    const toStart = win.start.getTime() - ref;
    if (status !== "ended") {
      if (toStart > 0 && toStart <= 2 * HOUR) out.push("start_2h");
      else if (toStart > 2 * HOUR && toStart <= 24 * HOUR) out.push("start_24h");
    } else {
      const closes = win.end.getTime() + 24 * HOUR;
      if (closes > ref && closes - ref <= 2 * HOUR) out.push("kudos_closing");
    }
    return out;
  }

  /* Download a meet as an .ics file. Returns false when it has no usable date. */
  function downloadIcs(meet) {
    const ics = buildIcs(meet, meetShareUrl(meet));
    if (!ics || typeof document === "undefined") return false;
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "weclub-meet.ics";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return true;
  }

  window.WeClubCalendar = { meetWindow, buildIcs, meetShareUrl, upcomingReminders, reminderKinds, downloadIcs };
})();
