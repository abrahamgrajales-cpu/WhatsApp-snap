/* ============================================================
   Our Chat, By the Numbers
   100% client-side WhatsApp chat parser + romantic stats dashboard.
   Nothing here ever leaves the browser — no network calls.
   ============================================================ */
(() => {
  "use strict";

  // ---------------------------------------------------------------
  // small DOM / format helpers
  // ---------------------------------------------------------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const svgNS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") n.className = v;
      else if (k === "html") n.innerHTML = v;
      else n.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) n.append(k);
    return n;
  };
  const svg = (tag, attrs = {}) => {
    const n = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const fmtInt = (n) => n.toLocaleString("en-US");
  const fmtDate = (d) => d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const fmtMonth = (y, m) => new Date(y, m, 1).toLocaleDateString(undefined, { year: "numeric", month: "short" });
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const fmtDuration = (ms) => {
    if (ms == null || !isFinite(ms)) return "—";
    const min = ms / 60000;
    if (min < 1) return "<1 min";
    if (min < 60) return `${Math.round(min)} min`;
    const hrs = min / 60;
    if (hrs < 24) return `${Math.round(hrs * 10) / 10} hr`;
    return `${Math.round(hrs / 24 * 10) / 10} days`;
  };

  // ---------------------------------------------------------------
  // floating hearts background
  // ---------------------------------------------------------------
  (function hearts() {
    const layer = $("#heartsLayer");
    const glyphs = ["💗", "💕", "❤️", "💖", "💞"];
    for (let i = 0; i < 18; i++) {
      const s = document.createElement("span");
      s.textContent = glyphs[i % glyphs.length];
      s.style.left = Math.random() * 100 + "%";
      s.style.animationDuration = 14 + Math.random() * 18 + "s";
      s.style.animationDelay = -Math.random() * 20 + "s";
      s.style.fontSize = 0.9 + Math.random() * 1.6 + "rem";
      layer.append(s);
    }
  })();

  // ---------------------------------------------------------------
  // theme toggle
  // ---------------------------------------------------------------
  const themeBtn = $("#themeToggle");
  themeBtn.addEventListener("click", () => {
    const root = document.documentElement;
    const current = root.getAttribute("data-theme") ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = current === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    themeBtn.textContent = next === "dark" ? "☀️" : "🌙";
  });

  // ---------------------------------------------------------------
  // tooltip
  // ---------------------------------------------------------------
  const tooltipEl = $("#tooltip");
  function showTooltip(x, y, html) {
    tooltipEl.innerHTML = html;
    tooltipEl.style.left = x + "px";
    tooltipEl.style.top = y + "px";
    tooltipEl.hidden = false;
  }
  function hideTooltip() { tooltipEl.hidden = true; }

  // ---------------------------------------------------------------
  // table-view toggles (generic)
  // ---------------------------------------------------------------
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".table-toggle");
    if (!btn) return;
    const target = $("#" + btn.dataset.target);
    if (!target) return;
    const showing = !target.hidden;
    target.hidden = showing;
    btn.textContent = showing ? "View as table" : "Hide table";
  });

  // =================================================================
  // PARSER
  // =================================================================
  const MEDIA_RE = /<Media omitted>|image omitted|video omitted|audio omitted|sticker omitted|GIF omitted|document omitted|Contact card omitted|Waiting for this message/i;
  const DELETED_RE = /This message was deleted|You deleted this message/i;
  const DATE_PREFIX_RE = /^\[?(\d{1,2}\/\d{1,2}\/\d{2,4}),\s?(\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?\s?m\.?)?)\]?\s*-?\s*(.*)$/i;
  const NAME_RE = /^([^:\n]{1,60}?):\s([\s\S]*)$/;
  const SYSTEM_NOTICE_RE = /Messages and calls are end-to-end encrypted|^.{0,40}is a contact\.?$|missed voice call|missed video call|created (this )?group|changed the subject|changed this group's icon|added |removed |left$|joined using this group|Your security code with|changed to /i;

  function parseChat(raw, dateOrder /* 'auto' | 'MDY' | 'DMY' */ = "auto") {
    const text = raw.replace(/[‎‏]/g, "").replace(/ /g, " ").replace(/﻿/g, "");
    const lines = text.split(/\r?\n/);
    const rawEntries = [];
    const dateSamples = [];

    for (const line of lines) {
      const m = line.match(DATE_PREFIX_RE);
      if (m) {
        const [, dateStr, timeStr, rest] = m;
        dateSamples.push(dateStr);
        const nm = rest.match(NAME_RE);
        if (nm && !SYSTEM_NOTICE_RE.test(nm[2])) {
          rawEntries.push({ dateStr, timeStr, sender: nm[1].trim(), text: nm[2], system: false });
        } else {
          rawEntries.push({ dateStr, timeStr, sender: null, text: rest, system: true });
        }
      } else if (rawEntries.length && line.trim() !== "") {
        rawEntries[rawEntries.length - 1].text += "\n" + line;
      }
    }

    // resolve ambiguous date order (DD/MM vs MM/DD)
    let order = dateOrder;
    if (order === "auto") {
      let mdySignal = false, dmySignal = false;
      for (const d of dateSamples) {
        const parts = d.split("/").map(Number);
        if (parts[0] > 12) dmySignal = true;
        if (parts[1] > 12) mdySignal = true;
      }
      order = mdySignal && !dmySignal ? "MDY" : "DMY"; // default to DMY (world default)
    }

    const messages = [];
    for (const e of rawEntries) {
      if (e.system) continue; // notices (encryption banner, group events, etc.)
      const dateParts = e.dateStr.split("/").map(Number);
      let day, month, year;
      if (order === "MDY") { month = dateParts[0]; day = dateParts[1]; year = dateParts[2]; }
      else { day = dateParts[0]; month = dateParts[1]; year = dateParts[2]; }
      if (year < 100) year += 2000;

      let hour = 0, minute = 0;
      const tm = e.timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s?([ap])?\.?\s?m?\.?/i);
      if (tm) {
        hour = Number(tm[1]);
        minute = Number(tm[2]);
        if (tm[4]) {
          const isPM = tm[4].toLowerCase() === "p";
          if (isPM && hour < 12) hour += 12;
          if (!isPM && hour === 12) hour = 0;
        }
      }
      const date = new Date(year, month - 1, day, hour, minute, 0);
      if (isNaN(date.getTime())) continue;

      const isMedia = MEDIA_RE.test(e.text);
      const isDeleted = DELETED_RE.test(e.text);
      messages.push({ date, sender: e.sender, rawText: e.text.trim(), isMedia, isDeleted });
    }
    messages.sort((a, b) => a.date - b.date);
    return { messages, dateOrderUsed: order };
  }

  // =================================================================
  // TEXT ANALYSIS HELPERS
  // =================================================================
  function extractEmojis(str) {
    const out = [];
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      const seg = new Intl.Segmenter("en", { granularity: "grapheme" });
      for (const { segment } of seg.segment(str)) {
        if (/\p{Extended_Pictographic}/u.test(segment)) out.push(segment);
      }
    } else {
      const m = str.match(/\p{Extended_Pictographic}/gu);
      if (m) out.push(...m);
    }
    return out;
  }

  const STOPWORDS = new Set(`a an the and or but is are was were be been being to of in on at it that this i you
    he she we they my your his her our their me him us them for with as by so if not no do does did have has had
    will would can could should just like what when where who how about also than then too very up down out ok okay
    yeah yes ya im ive youre dont cant im its de la que el en y a los se del las un por con no una su para es al lo
    como mas pero sus le ya o este si porque esta entre cuando muy sin sobre tambien me hasta hay donde quien desde
    todo nos durante todos uno les ni contra otros ese eso ante ellos esto mi antes algunos unos yo otro otras otra
    tanto esa estos mucho quienes nada muchos cual poco ella estar estas algunas algo nosotros tu tus ellas eres soy
    fue son ser esta están está bien mas mucho pues oye jaja jajaja jeje que qué`.split(/\s+/).filter(Boolean));

  function tokenizeWords(str) {
    const noEmoji = str.replace(/\p{Extended_Pictographic}/gu, " ");
    const cleaned = noEmoji.toLowerCase().replace(/https?:\/\/\S+/g, " ").replace(/[^\p{L}\p{N}'’]+/gu, " ");
    return cleaned.split(/\s+/).filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
  }

  const LOVE_PHRASES = [
    "i love you", "love you", "love u", "ily", "te amo", "te quiero", "mi amor", "amor mio", "amor mío",
    "cariño", "carino", "corazón", "corazon", "miss you", "extraño", "extrañarte", "hermosa", "hermoso",
    "linda", "lindo", "besos", "beso", "mi vida", "mi cielo", "princesa", "mi reina", "mi rey", "preciosa",
    "guapa", "guapo", "mi amorcito", "bebe", "bebé", "baby", "babe"
  ].sort((a, b) => b.length - a.length);

  function countLovePhrases(text) {
    const t = text.toLowerCase();
    let count = 0;
    let remaining = t;
    for (const phrase of LOVE_PHRASES) {
      const re = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
      const found = remaining.match(re);
      if (found) {
        count += found.length;
        remaining = remaining.replace(re, " ");
      }
    }
    return count;
  }

  // =================================================================
  // STATS ENGINE
  // =================================================================
  function computeStats(messages) {
    const counts = {};
    for (const m of messages) counts[m.sender] = (counts[m.sender] || 0) + 1;
    const senders = Object.entries(counts).sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 2);
    const filtered = messages.filter((m) => senders.includes(m.sender));
    const [nameA, nameB] = senders;

    const stat = () => ({ [nameA]: 0, [nameB]: 0 });
    const wordCount = stat(), charCount = stat(), msgCount = stat(), loveCount = stat();
    const emojiFreq = new Map(); // emoji -> {count, bySender:{}}
    const wordFreq = new Map(); // word -> {count, bySender:{}}
    const dailyBySender = new Map(); // dateKey -> {A,B,total}
    const monthlyBySender = new Map(); // yyyy-mm -> {A,B}
    const hourWeekday = Array.from({ length: 7 }, () => Array(24).fill(0));
    const initiationsByDay = new Map(); // dateKey -> sender of first msg
    const responseTimes = stat();
    responseTimes[nameA] = []; responseTimes[nameB] = [];

    let firstMessage = null, lastMessage = null, firstTextMessage = null, lastTextMessage = null;
    let longestMessage = { sender: null, text: "", len: 0 };
    let mostEmojiMsg = { sender: null, text: "", count: 0, date: null };
    let firstLoveMsg = null;
    let prev = null;

    for (const m of filtered) {
      msgCount[m.sender]++;
      if (!firstMessage) firstMessage = m;
      lastMessage = m;

      const dateKey = m.date.toISOString().slice(0, 10);
      const monthKey = `${m.date.getFullYear()}-${String(m.date.getMonth() + 1).padStart(2, "0")}`;
      if (!dailyBySender.has(dateKey)) dailyBySender.set(dateKey, { [nameA]: 0, [nameB]: 0, total: 0 });
      const day = dailyBySender.get(dateKey);
      day[m.sender]++; day.total++;
      if (!monthlyBySender.has(monthKey)) monthlyBySender.set(monthKey, { [nameA]: 0, [nameB]: 0 });
      monthlyBySender.get(monthKey)[m.sender]++;

      hourWeekday[m.date.getDay()][m.date.getHours()]++;

      if (!initiationsByDay.has(dateKey)) initiationsByDay.set(dateKey, m.sender);

      if (prev && prev.sender !== m.sender) {
        const delta = m.date - prev.date;
        if (delta > 0 && delta < 1000 * 60 * 60 * 12) responseTimes[m.sender].push(delta);
      }
      prev = m;

      if (!m.isMedia && !m.isDeleted) {
        if (!firstTextMessage) firstTextMessage = m;
        lastTextMessage = m;
        const words = tokenizeWords(m.rawText);
        wordCount[m.sender] += words.length;
        charCount[m.sender] += m.rawText.length;

        if (m.rawText.length > longestMessage.len) {
          longestMessage = { sender: m.sender, text: m.rawText.slice(0, 220), len: m.rawText.length, date: m.date };
        }

        const emojis = extractEmojis(m.rawText);
        if (emojis.length > mostEmojiMsg.count) {
          mostEmojiMsg = { sender: m.sender, text: m.rawText.slice(0, 220), count: emojis.length, date: m.date };
        }
        for (const em of emojis) {
          if (!emojiFreq.has(em)) emojiFreq.set(em, { count: 0, bySender: { [nameA]: 0, [nameB]: 0 } });
          const rec = emojiFreq.get(em);
          rec.count++; rec.bySender[m.sender]++;
        }
        for (const w of words) {
          if (!wordFreq.has(w)) wordFreq.set(w, { count: 0, bySender: { [nameA]: 0, [nameB]: 0 } });
          const rec = wordFreq.get(w);
          rec.count++; rec.bySender[m.sender]++;
        }
        const love = countLovePhrases(m.rawText);
        if (love > 0) {
          loveCount[m.sender] += love;
          if (!firstLoveMsg) firstLoveMsg = { sender: m.sender, text: m.rawText.slice(0, 220), date: m.date };
        }
      }
    }

    // busiest day
    let busiestDay = { key: null, count: 0 };
    for (const [key, v] of dailyBySender) if (v.total > busiestDay.count) busiestDay = { key, count: v.total };

    // longest streak of consecutive calendar days with activity
    const sortedDays = Array.from(dailyBySender.keys()).sort();
    let longestStreak = 0, curStreak = 0, prevDate = null;
    for (const key of sortedDays) {
      const d = new Date(key + "T00:00:00");
      if (prevDate && (d - prevDate) === 86400000) curStreak++; else curStreak = 1;
      longestStreak = Math.max(longestStreak, curStreak);
      prevDate = d;
    }

    // initiations tally
    const initTally = { [nameA]: 0, [nameB]: 0 };
    for (const s of initiationsByDay.values()) initTally[s]++;

    const median = (arr) => {
      if (!arr.length) return null;
      const s = [...arr].sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    };

    const totalDays = firstMessage && lastMessage
      ? Math.round((lastMessage.date - firstMessage.date) / 86400000) + 1 : 0;

    return {
      nameA, nameB, senders,
      totalMessages: filtered.length,
      msgCount, wordCount, charCount, loveCount,
      emojiFreq, wordFreq, dailyBySender, monthlyBySender, hourWeekday,
      initTally, responseMedian: { [nameA]: median(responseTimes[nameA]), [nameB]: median(responseTimes[nameB]) },
      firstMessage, lastMessage, firstTextMessage, lastTextMessage, longestMessage, mostEmojiMsg, firstLoveMsg,
      busiestDay, longestStreak, totalDays,
    };
  }

  // =================================================================
  // CHART BUILDERS (hand-rolled SVG, no dependencies)
  // =================================================================
  function clearSvg(s) { while (s.firstChild) s.removeChild(s.firstChild); }

  function drawLegend(container, items) {
    container.innerHTML = "";
    for (const it of items) {
      const chip = el("span", {});
      chip.append(el("span", { class: "swatch", style: `background:${it.color}` }));
      chip.append(document.createTextNode(it.label));
      container.append(chip);
    }
  }

  // ---- monthly line/area chart, two series ----
  function renderTimeline(svgEl, stats) {
    const months = Array.from(stats.monthlyBySender.keys()).sort();
    const W = 860, H = 260, padL = 40, padR = 34, padT = 16, padB = 30;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    clearSvg(svgEl);
    svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);
    if (!months.length) return;

    const maxV = Math.max(1, ...months.map((k) => Math.max(
      stats.monthlyBySender.get(k)[stats.nameA], stats.monthlyBySender.get(k)[stats.nameB])));
    const x = (i) => padL + (months.length === 1 ? innerW / 2 : (i / (months.length - 1)) * innerW);
    const y = (v) => padT + innerH - (v / maxV) * innerH;

    // gridlines
    const gridSteps = 4;
    for (let i = 0; i <= gridSteps; i++) {
      const gy = padT + (innerH / gridSteps) * i;
      svgEl.append(svg("line", { class: "gridline", x1: padL, x2: W - padR, y1: gy, y2: gy }));
      const val = Math.round(maxV - (maxV / gridSteps) * i);
      const t = svg("text", { x: padL - 8, y: gy + 3, "text-anchor": "end" });
      t.textContent = val; svgEl.append(t);
    }

    const seriesDefs = [
      { key: stats.nameA, color: cssVar("--series-1") },
      { key: stats.nameB, color: cssVar("--series-2") },
    ];

    for (const s of seriesDefs) {
      const pts = months.map((k, i) => [x(i), y(stats.monthlyBySender.get(k)[s.key])]);
      const path = "M " + pts.map((p) => p.join(",")).join(" L ");
      svgEl.append(svg("path", { d: path, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }));
      pts.forEach(([px, py], i) => {
        const c = svg("circle", { cx: px, cy: py, r: 3.5, fill: s.color, "data-i": i, class: "pt" });
        c.style.cursor = "pointer";
        c.addEventListener("mousemove", (e) => {
          const [yy, mm] = months[i].split("-");
          showTooltip(e.clientX, e.clientY, `<strong>${fmtMonth(+yy, +mm - 1)}</strong><br>${s.key}: ${stats.monthlyBySender.get(months[i])[s.key]}`);
        });
        c.addEventListener("mouseleave", hideTooltip);
        svgEl.append(c);
      });
    }

    // x labels (sparse)
    const labelEvery = Math.max(1, Math.ceil(months.length / 8));
    months.forEach((k, i) => {
      if (i % labelEvery !== 0 && i !== months.length - 1) return;
      const [yy, mm] = k.split("-");
      const anchor = i === months.length - 1 ? "end" : i === 0 ? "start" : "middle";
      const t = svg("text", { x: x(i), y: H - 8, "text-anchor": anchor });
      t.textContent = fmtMonth(+yy, +mm - 1);
      svgEl.append(t);
    });

    svgEl.append(svg("line", { class: "axis-line", x1: padL, x2: W - padR, y1: padT + innerH, y2: padT + innerH }));

    // legend + table
    drawLegend($("#timelineCard .card-head").parentElement.querySelector(".legend") || makeLegendSlot("timelineCard"), [
      { label: stats.nameA, color: seriesDefs[0].color }, { label: stats.nameB, color: seriesDefs[1].color },
    ]);

    const tableHost = $("#timelineTable");
    tableHost.innerHTML = "";
    const table = el("table");
    table.append(el("tr", {}, el("th", {}, "Month"), el("th", {}, stats.nameA), el("th", {}, stats.nameB)));
    for (const k of months) {
      const [yy, mm] = k.split("-");
      const v = stats.monthlyBySender.get(k);
      table.append(el("tr", {}, el("td", {}, fmtMonth(+yy, +mm - 1)), el("td", {}, String(v[stats.nameA])), el("td", {}, String(v[stats.nameB]))));
    }
    tableHost.append(table);
  }
  function makeLegendSlot(cardId) {
    const card = $("#" + cardId);
    const slot = el("div", { class: "legend" });
    card.querySelector(".card-head").after(slot);
    return slot;
  }

  // ---- hour x weekday heatmap ----
  function renderHeatmap(svgEl, stats) {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const W = 860, H = 230, padL = 46, padR = 10, padT = 10, padB = 20;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    const cellW = innerW / 24, cellH = innerH / 7;
    clearSvg(svgEl);
    svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);

    const max = Math.max(1, ...stats.hourWeekday.flat());
    const seqLo = { r: 255, g: 227, b: 236 }; // --seq-100 approx
    const seqHi = hexToRgb(cssVar("--seq-700") || "#7a1a3a");
    const seqLoRgb = hexToRgb(cssVar("--seq-100") || "#ffe3ec");

    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const v = stats.hourWeekday[d][h];
        const t = v / max;
        const color = lerpRgb(seqLoRgb, seqHi, t);
        const rect = svg("rect", {
          x: padL + h * cellW + 1, y: padT + d * cellH + 1,
          width: cellW - 2, height: cellH - 2, rx: 3,
          fill: `rgb(${color.r},${color.g},${color.b})`,
        });
        rect.style.cursor = "pointer";
        rect.addEventListener("mousemove", (e) => {
          showTooltip(e.clientX, e.clientY, `<strong>${days[d]} ${h}:00–${h + 1}:00</strong><br>${v} message${v === 1 ? "" : "s"}`);
        });
        rect.addEventListener("mouseleave", hideTooltip);
        svgEl.append(rect);
      }
    }
    for (let d = 0; d < 7; d++) {
      const t = svg("text", { x: padL - 8, y: padT + d * cellH + cellH / 2 + 3, "text-anchor": "end" });
      t.textContent = days[d]; svgEl.append(t);
    }
    for (let h = 0; h < 24; h += 3) {
      const t = svg("text", { x: padL + h * cellW + cellW / 2, y: H - 4, "text-anchor": "middle" });
      t.textContent = h + ":00"; svgEl.append(t);
    }

    const tableHost = $("#heatmapTable");
    tableHost.innerHTML = "";
    const table = el("table");
    table.append(el("tr", {}, el("th", {}, "Day"), el("th", {}, "Busiest hour"), el("th", {}, "Messages that hour")));
    for (let d = 0; d < 7; d++) {
      let bestH = 0, bestV = -1;
      for (let h = 0; h < 24; h++) if (stats.hourWeekday[d][h] > bestV) { bestV = stats.hourWeekday[d][h]; bestH = h; }
      table.append(el("tr", {}, el("td", {}, days[d]), el("td", {}, `${bestH}:00`), el("td", {}, String(bestV))));
    }
    tableHost.append(table);
  }
  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function lerpRgb(a, b, t) {
    return { r: Math.round(a.r + (b.r - a.r) * t), g: Math.round(a.g + (b.g - a.g) * t), b: Math.round(a.b + (b.b - a.b) * t) };
  }

  // ---- donut chart (2 slices) ----
  function renderDonut(svgEl, items) {
    const W = 400, H = 240, cx = 190, cy = 120, rOuter = 70, rInner = 42;
    clearSvg(svgEl);
    svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const total = items.reduce((s, i) => s + i.value, 0) || 1;
    let angle = -Math.PI / 2;
    for (const it of items) {
      const frac = it.value / total;
      const a0 = angle, a1 = angle + frac * Math.PI * 2;
      angle = a1;
      const large = frac > 0.5 ? 1 : 0;
      const p0 = [cx + rOuter * Math.cos(a0), cy + rOuter * Math.sin(a0)];
      const p1 = [cx + rOuter * Math.cos(a1), cy + rOuter * Math.sin(a1)];
      const p2 = [cx + rInner * Math.cos(a1), cy + rInner * Math.sin(a1)];
      const p3 = [cx + rInner * Math.cos(a0), cy + rInner * Math.sin(a0)];
      const d = `M ${p0.join(",")} A ${rOuter},${rOuter} 0 ${large} 1 ${p1.join(",")} L ${p2.join(",")} A ${rInner},${rInner} 0 ${large} 0 ${p3.join(",")} Z`;
      const path = svg("path", { d, fill: it.color, stroke: cssVar("--surface-1"), "stroke-width": 2 });
      path.style.cursor = "pointer";
      path.addEventListener("mousemove", (e) => {
        showTooltip(e.clientX, e.clientY, `<strong>${it.label}</strong><br>${it.value} day${it.value === 1 ? "" : "s"} (${Math.round(frac * 100)}%)`);
      });
      path.addEventListener("mouseleave", hideTooltip);
      svgEl.append(path);

      // direct label
      const mid = (a0 + a1) / 2;
      const lx = cx + (rOuter + 16) * Math.cos(mid), ly = cy + (rOuter + 16) * Math.sin(mid);
      const t = svg("text", { x: lx, y: ly, "text-anchor": lx > cx ? "start" : "end" });
      t.textContent = `${it.label} ${Math.round(frac * 100)}%`;
      svgEl.append(t);
    }
    const centerT = svg("text", { x: cx, y: cy, "text-anchor": "middle", "font-size": 13, "font-weight": 700 });
    centerT.setAttribute("fill", cssVar("--text-primary"));
    centerT.textContent = `${total} days`;
    svgEl.append(centerT);
  }

  // ---- horizontal bar chart ----
  function renderHBar(svgEl, items, opts = {}) {
    const W = 860;
    const rowH = opts.rowH || 30;
    const longestLabel = Math.max(...items.map((i) => String(i.label).length));
    const padL = opts.padL || Math.max(46, Math.min(220, 16 + longestLabel * 7));
    const padR = 60, padT = 8, padB = 8;
    const H = items.length * rowH + padT + padB;
    clearSvg(svgEl);
    svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const max = Math.max(1, ...items.map((i) => i.value));
    const innerW = W - padL - padR;
    items.forEach((it, i) => {
      const y = padT + i * rowH;
      const w = (it.value / max) * innerW;
      const label = svg("text", { x: padL - 8, y: y + rowH / 2 + 4, "text-anchor": "end" });
      label.textContent = it.label; svgEl.append(label);
      const rect = svg("rect", { x: padL, y: y + 5, width: Math.max(2, w), height: rowH - 12, rx: 6, fill: it.color });
      rect.style.cursor = "pointer";
      rect.addEventListener("mousemove", (e) => showTooltip(e.clientX, e.clientY, `<strong>${it.label}</strong><br>${it.value}`));
      rect.addEventListener("mouseleave", hideTooltip);
      svgEl.append(rect);
      const val = svg("text", { x: padL + w + 8, y: y + rowH / 2 + 4 });
      val.textContent = fmtInt(it.value); svgEl.append(val);
    });
  }

  // =================================================================
  // RENDER DASHBOARD
  // =================================================================
  function renderDashboard(stats) {
    $("#nameA").textContent = stats.nameA;
    $("#nameB").textContent = stats.nameB;
    $("#dateRange").textContent = stats.firstMessage
      ? `${fmtDate(stats.firstMessage.date)} → ${fmtDate(stats.lastMessage.date)} · ${fmtInt(stats.totalDays)} days`
      : "";

    const colorA = cssVar("--series-1"), colorB = cssVar("--series-2");

    // stat tiles
    const totalLove = stats.loveCount[stats.nameA] + stats.loveCount[stats.nameB];
    const tiles = [
      { icon: "💬", value: fmtInt(stats.totalMessages), label: "messages exchanged" },
      { icon: "📅", value: fmtInt(stats.totalDays), label: "days in this chat" },
      { icon: "🔥", value: fmtInt(stats.longestStreak), label: "longest daily streak" },
      { icon: "📝", value: fmtInt(stats.wordCount[stats.nameA] + stats.wordCount[stats.nameB]), label: "words typed" },
      { icon: "😍", value: fmtInt(stats.emojiFreq.size ? Array.from(stats.emojiFreq.values()).reduce((s, v) => s + v.count, 0) : 0), label: "emoji sent" },
      { icon: "💗", value: fmtInt(totalLove), label: "“love you” moments" },
    ];
    const grid = $("#statGrid");
    grid.innerHTML = "";
    for (const t of tiles) {
      grid.append(el("div", { class: "stat-tile" },
        el("div", { class: "icon" }, t.icon),
        el("div", { class: "value" }, t.value),
        el("div", { class: "label" }, t.label)));
    }

    renderTimeline($("#timelineChart"), stats);
    renderHeatmap($("#heatmapChart"), stats);

    renderDonut($("#initChart"), [
      { label: stats.nameA, value: stats.initTally[stats.nameA], color: colorA },
      { label: stats.nameB, value: stats.initTally[stats.nameB], color: colorB },
    ]);
    { const tableHost = $("#initTable"); tableHost.innerHTML = "";
      const table = el("table"); table.append(el("tr", {}, el("th", {}, "Person"), el("th", {}, "Days initiated")));
      table.append(el("tr", {}, el("td", {}, stats.nameA), el("td", {}, String(stats.initTally[stats.nameA]))));
      table.append(el("tr", {}, el("td", {}, stats.nameB), el("td", {}, String(stats.initTally[stats.nameB]))));
      tableHost.append(table); }

    renderHBar($("#responseChart"), [
      { label: stats.nameA, value: stats.responseMedian[stats.nameA] || 0, color: colorA },
      { label: stats.nameB, value: stats.responseMedian[stats.nameB] || 0, color: colorB },
    ].map((d) => ({ ...d, valueLabel: fmtDuration(d.value) })), { rowH: 46 });
    // overwrite bar value text with human duration
    $$("#responseChart text").forEach((t, i) => {
      if (i === 1) t.textContent = fmtDuration(stats.responseMedian[stats.nameA]);
      if (i === 3) t.textContent = fmtDuration(stats.responseMedian[stats.nameB]);
    });
    { const tableHost = $("#responseTable"); tableHost.innerHTML = "";
      const table = el("table"); table.append(el("tr", {}, el("th", {}, "Person"), el("th", {}, "Median reply time")));
      table.append(el("tr", {}, el("td", {}, stats.nameA), el("td", {}, fmtDuration(stats.responseMedian[stats.nameA]))));
      table.append(el("tr", {}, el("td", {}, stats.nameB), el("td", {}, fmtDuration(stats.responseMedian[stats.nameB]))));
      tableHost.append(table); }

    // top emoji (overall top 10, colored by dominant sender)
    const topEmoji = Array.from(stats.emojiFreq.entries()).sort((a, b) => b[1].count - a[1].count).slice(0, 10)
      .map(([em, rec]) => ({
        label: em, value: rec.count,
        color: rec.bySender[stats.nameA] >= rec.bySender[stats.nameB] ? colorA : colorB,
      }));
    if (topEmoji.length) renderHBar($("#emojiChart"), topEmoji, { rowH: 30 });
    else $("#emojiChart").parentElement.parentElement.hidden = true;
    { const tableHost = $("#emojiTable"); tableHost.innerHTML = "";
      const table = el("table"); table.append(el("tr", {}, el("th", {}, "Emoji"), el("th", {}, "Count"), el("th", {}, "Mostly used by")));
      for (const [em, rec] of Array.from(stats.emojiFreq.entries()).sort((a, b) => b[1].count - a[1].count).slice(0, 20)) {
        const who = rec.bySender[stats.nameA] >= rec.bySender[stats.nameB] ? stats.nameA : stats.nameB;
        table.append(el("tr", {}, el("td", {}, em), el("td", {}, String(rec.count)), el("td", {}, who)));
      }
      tableHost.append(table); }

    // word cloud
    drawLegend($("#wordLegend"), [{ label: stats.nameA, color: colorA }, { label: stats.nameB, color: colorB }]);
    const topWords = Array.from(stats.wordFreq.entries()).sort((a, b) => b[1].count - a[1].count).slice(0, 40);
    const cloud = $("#wordCloud"); cloud.innerHTML = "";
    const maxWordCount = topWords.length ? topWords[0][1].count : 1;
    for (const [word, rec] of topWords) {
      const size = 13 + (rec.count / maxWordCount) * 26;
      const color = rec.bySender[stats.nameA] >= rec.bySender[stats.nameB] ? colorA : colorB;
      const span = el("span", { class: "w", style: `font-size:${size}px;color:${color}`, title: `${rec.count} times` }, word);
      cloud.append(span);
    }
    if (!topWords.length) cloud.append(el("p", { class: "muted" }, "Not enough text to build a word cloud yet."));

    // love stats
    const loveHost = $("#loveStats"); loveHost.innerHTML = "";
    const loveTiles = [
      { value: stats.loveCount[stats.nameA], label: `“love” moments from ${stats.nameA}` },
      { value: stats.loveCount[stats.nameB], label: `“love” moments from ${stats.nameB}` },
      { value: stats.longestStreak, label: "day streak talking every day" },
    ];
    for (const t of loveTiles) loveHost.append(el("div", { class: "tile" }, el("div", { class: "value" }, fmtInt(t.value)), el("div", { class: "label" }, t.label)));

    // milestones
    const rail = $("#milestoneRail"); rail.innerHTML = "";
    const milestones = [];
    if (stats.firstTextMessage) milestones.push({ date: stats.firstTextMessage.date, title: "Where it all began", detail: `${stats.firstTextMessage.sender}: “${clip(stats.firstTextMessage.rawText)}”` });
    if (stats.busiestDay.key) milestones.push({ date: new Date(stats.busiestDay.key + "T00:00:00"), title: `Busiest day — ${stats.busiestDay.count} messages`, detail: "You two couldn't stop talking." });
    if (stats.longestMessage.sender) milestones.push({ date: stats.longestMessage.date, title: `Longest message — ${stats.longestMessage.len} characters`, detail: `${stats.longestMessage.sender}: “${clip(stats.longestMessage.text)}”` });
    if (stats.mostEmojiMsg.sender) milestones.push({ date: stats.mostEmojiMsg.date, title: `Most emoji in one message (${stats.mostEmojiMsg.count})`, detail: `${stats.mostEmojiMsg.sender}: “${clip(stats.mostEmojiMsg.text)}”` });
    if (stats.firstLoveMsg) milestones.push({ date: stats.firstLoveMsg.date, title: "First “I love you” moment", detail: `${stats.firstLoveMsg.sender}: “${clip(stats.firstLoveMsg.text)}”` });
    if (stats.lastTextMessage) milestones.push({ date: stats.lastTextMessage.date, title: "Most recent message", detail: `${stats.lastTextMessage.sender}: “${clip(stats.lastTextMessage.rawText)}”` });
    milestones.sort((a, b) => a.date - b.date);
    for (const m of milestones) {
      rail.append(el("div", { class: "milestone" },
        el("div", { class: "m-date" }, fmtDate(m.date)),
        el("div", { class: "m-title" }, m.title),
        el("div", { class: "m-detail" }, m.detail)));
    }
  }
  function clip(s, n = 140) { return s.length > n ? s.slice(0, n) + "…" : s; }

  // =================================================================
  // WIRING: upload / paste / demo
  // =================================================================
  const landing = $("#landing"), dashboard = $("#dashboard");
  const errorMsg = $("#parseError");

  function runAnalysis(rawText) {
    errorMsg.hidden = true;
    const { messages } = parseChat(rawText);
    if (messages.length < 5) {
      errorMsg.textContent = "Hmm, that doesn't look like a WhatsApp export we can read. Make sure you exported “Without Media” as a .txt file.";
      errorMsg.hidden = false;
      return;
    }
    const stats = computeStats(messages);
    if (!stats.nameA || !stats.nameB) {
      errorMsg.textContent = "We need messages from two people to build a snapshot.";
      errorMsg.hidden = false;
      return;
    }
    renderDashboard(stats);
    landing.hidden = true;
    dashboard.hidden = false;
    window.scrollTo(0, 0);
  }

  const dropzone = $("#dropzone"), fileInput = $("#fileInput");
  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault(); dropzone.classList.remove("dragover");
    const file = e.dataTransfer.files[0];
    if (file) readFile(file);
  });
  fileInput.addEventListener("change", () => { if (fileInput.files[0]) readFile(fileInput.files[0]); });
  function readFile(file) {
    const reader = new FileReader();
    reader.onload = () => runAnalysis(reader.result);
    reader.readAsText(file);
  }

  $("#pasteBtn").addEventListener("click", () => {
    const text = $("#pasteArea").value;
    if (text.trim()) runAnalysis(text);
  });

  $("#demoBtn").addEventListener("click", async () => {
    try {
      const res = await fetch("sample-chat.txt");
      const text = await res.text();
      runAnalysis(text);
    } catch (err) {
      errorMsg.textContent = "Couldn't load the sample chat (are you opening this file directly instead of via a local server?).";
      errorMsg.hidden = false;
    }
  });

  $("#startOverBtn").addEventListener("click", () => {
    dashboard.hidden = true;
    landing.hidden = false;
  });

  $("#printBtn").addEventListener("click", () => window.print());
})();
