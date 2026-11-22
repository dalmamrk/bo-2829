(function () {
  "use strict";

  const ENDPOINT =
    "https://api.open-meteo.com/v1/forecast?latitude=44.4789&longitude=11.2982&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,weather_code&timezone=Europe%2FRome&start_date=2026-11-28&end_date=2026-11-28";
  const CACHE_KEY = "bonov26_weather_v1";
  const CACHE_TTL_MS = 60 * 60 * 1000;
  const FETCH_TIMEOUT_MS = 6000;
  const TARGET_DATE = "2026-11-28";

  // Tabella WMO (10 categorie in italiano)
  function mapWmoCode(code) {
    if (code === 0) return { icon: "☀️", label: "Sereno" };
    if (code === 1 || code === 2) return { icon: "🌤️", label: "Poco nuvoloso" };
    if (code === 3) return { icon: "☁️", label: "Coperto" };
    if (code === 45 || code === 48) return { icon: "🌫️", label: "Nebbia" };
    if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) {
      return { icon: "🌦️", label: "Pioviggine" };
    }
    if (code === 61 || code === 63 || code === 65 || code === 66 || code === 67) {
      return { icon: "🌧️", label: "Pioggia" };
    }
    if (code === 71 || code === 73 || code === 75 || code === 77) {
      return { icon: "❄️", label: "Neve" };
    }
    if (code === 80 || code === 81 || code === 82) {
      return { icon: "🌦️", label: "Rovesci" };
    }
    if (code === 85 || code === 86) {
      return { icon: "🌨️", label: "Rovesci di neve" };
    }
    if (code === 95 || code === 96 || code === 99) {
      return { icon: "⛈️", label: "Temporale" };
    }
    return { icon: "☁️", label: "Variabile" };
  }

  function isNum(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function parseHourlySlots(payload) {
    if (!payload || typeof payload !== "object" || !payload.hourly) return null;
    const h = payload.hourly;
    if (!Array.isArray(h.time) || h.time.length === 0) return null;

    const reqArrays = [
      h.temperature_2m,
      h.apparent_temperature,
      h.precipitation_probability,
      h.wind_gusts_10m,
      h.weather_code
    ];
    if (reqArrays.some((a) => !Array.isArray(a))) return null;

    const slots = [];
    for (let i = 0; i < h.time.length; i++) {
      const t = String(h.time[i]);
      if (!t.startsWith(TARGET_DATE + "T")) continue;
      const hourNum = Number(t.slice(11, 13));
      if (!Number.isInteger(hourNum) || hourNum < 10 || hourNum > 18) continue;

      const temp = Number(h.temperature_2m[i]);
      const apparent = Number(h.apparent_temperature[i]);
      const pop = Number(h.precipitation_probability[i]);
      const gust = Number(h.wind_gusts_10m[i]);
      const code = Number(h.weather_code[i]);

      if (![temp, apparent, pop, gust, code].every(isNum)) continue;

      slots.push({
        hour: hourNum,
        label: String(hourNum).padStart(2, "0") + ":00",
        temp,
        apparent,
        pop: Math.max(0, Math.min(100, Math.round(pop))),
        gust,
        wmo: mapWmoCode(code)
      });
    }

    return slots.length === 9 ? slots : null;
  }

  function formatCachedTime(ts) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return "";
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !isNum(parsed.timestamp) || !parsed.data) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), data }));
    } catch {
      // Ignore storage quota errors
    }
  }

  function renderCard(card, slots, staleTimestamp) {
    const temps = slots.map((s) => s.temp);
    const minT = Math.round(Math.min(...temps));
    const maxT = Math.round(Math.max(...temps));
    const maxPop = Math.max(...slots.map((s) => s.pop));
    const maxGust = Math.round(Math.max(...slots.map((s) => s.gust)));
    const minApparent = Math.min(...slots.map((s) => s.apparent));
    const maxPop11_17 = Math.max(
      ...slots.filter((s) => s.hour >= 11 && s.hour <= 17).map((s) => s.pop)
    );

    card.replaceChildren();

    const head = document.createElement("div");
    head.className = "weather-card__head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "weather-card__title-wrap";

    const title = document.createElement("h3");
    title.className = "weather-card__title";
    title.textContent = "Meteo sabato 28 nov · San Luca";
    titleWrap.appendChild(title);

    if (staleTimestamp) {
      const stale = document.createElement("span");
      stale.className = "weather-card__stale mono";
      stale.textContent = `aggiornato alle ${formatCachedTime(staleTimestamp)}`;
      titleWrap.appendChild(stale);
    }

    const summary = document.createElement("div");
    summary.className = "weather-card__summary mono";
    summary.textContent = `${minT}° / ${maxT}°C · Pioggia max ${maxPop}% · Raffiche ${maxGust} km/h`;

    head.append(titleWrap, summary);
    card.appendChild(head);

    const grid = document.createElement("div");
    grid.className = "weather-grid";
    grid.setAttribute("role", "list");
    grid.setAttribute("aria-label", "Previsioni orarie dalle 10:00 alle 18:00");

    slots.forEach((slot) => {
      const col = document.createElement("div");
      col.className = "weather-col" + (slot.hour >= 16 ? " weather-col--twilight" : "");
      col.setAttribute("role", "listitem");

      const hEl = document.createElement("span");
      hEl.className = "weather-col__hour mono";
      hEl.textContent = slot.label;

      const iconEl = document.createElement("span");
      iconEl.className = "weather-col__icon";
      iconEl.textContent = slot.wmo.icon;
      iconEl.title = slot.wmo.label;
      iconEl.setAttribute("aria-label", slot.wmo.label);

      const tEl = document.createElement("strong");
      tEl.className = "weather-col__temp mono";
      tEl.textContent = `${Math.round(slot.temp)}°`;

      const pEl = document.createElement("span");
      pEl.className = "weather-col__pop mono";
      pEl.textContent = `${slot.pop}%`;

      col.append(hEl, iconEl, tEl, pEl);
      grid.appendChild(col);
    });

    card.appendChild(grid);

    const warnings = [];
    if (maxPop11_17 >= 50) {
      warnings.push("Probabile pioggia: sentieri dei colli scivolosi, valuta l'Opzione A o B.");
    }
    if (maxGust >= 40) {
      warnings.push("Vento forte in cresta (Monte Albano, San Luca).");
    }
    if (minApparent <= 3) {
      warnings.push("Freddo: strati in più e guanti.");
    }

    if (warnings.length > 0) {
      const warnRow = document.createElement("p");
      warnRow.className = "weather-card__alerts";
      warnRow.textContent = warnings.join(" ");
      card.appendChild(warnRow);
    }

    const foot = document.createElement("div");
    foot.className = "weather-card__credit";
    const link = document.createElement("a");
    link.href = "https://open-meteo.com/";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open-Meteo.com (CC BY 4.0)";
    foot.append("Dati meteo: ", link);
    card.appendChild(foot);

    card.hidden = false;
  }

  async function init() {
    const card = document.getElementById("weather-card");
    if (!card) return;

    const cached = readCache();
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      const cachedSlots = parseHourlySlots(cached.data);
      if (cachedSlots) {
        renderCard(card, cachedSlots, null);
        return;
      }
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
      : null;

    try {
      const resp = await fetch(ENDPOINT, {
        signal: controller ? controller.signal : undefined
      });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();
      const slots = parseHourlySlots(data);
      if (!slots) {
        console.info("Meteo: dati fuori finestra o incompleti per il 28/11.");
        card.hidden = true;
        return;
      }
      writeCache(data);
      renderCard(card, slots, null);
    } catch (err) {
      if (cached) {
        const staleSlots = parseHourlySlots(cached.data);
        if (staleSlots) {
          renderCard(card, staleSlots, cached.timestamp);
          return;
        }
      }
      console.info("Meteo non disponibile:", err && err.message ? err.message : "offline");
      card.hidden = true;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  window.BONO_WEATHER = { init };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
