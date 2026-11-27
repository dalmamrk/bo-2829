(function () {
  "use strict";

  const CFG = window.BONO_CONFIG;
  const DATA = window.BONO_DATA;

  const state = {
    theme: document.documentElement.dataset.theme === "sun" ? "sun" : "dark",
    routeId: DATA.defaultRouteId || "spada",
    startMin: toMin(CFG.defaultStartTime),
    stopMin: CFG.defaultSanLucaStopMin,
    showAllTracks: false,
    showPois: false,
    topoMode: false,
    gpsActive: false,
    mapLocked: window.matchMedia("(pointer: coarse)").matches
  };

  /* -------------------- 1. TimeEngine -------------------- */
  function toMin(hhmm) {
    const [h, m] = String(hhmm).split(":").map(Number);
    return h * 60 + m;
  }

  function fromMin(totalMin) {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }

  function formatDuration(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return h > 0 ? h + "h " + String(m).padStart(2, "0") + "m" : m + "m";
  }

  function formatKm(km) {
    return km.toFixed(1).replace(".", ",") + " km";
  }

  function computeRouteTiming(route, startMin, stopMin) {
    const sunsetMin = toMin(CFG.sunsetTime);
    const climbMin = CFG.sanLucaClimbMinutes;
    const sanLucaArrivalMin = startMin + climbMin;
    const sanLucaDepartMin = sanLucaArrivalMin + stopMin;
    const finishMin = sanLucaDepartMin + route.walkMinutesAfterSanLuca;
    const lightMarginMin = sunsetMin - finishMin;

    let status = "ok";
    let lightText = "";

    if (lightMarginMin >= CFG.safeLightBufferMin) {
      status = "ok";
      lightText = "+" + formatDuration(lightMarginMin) + " prima del tramonto";
    } else if (lightMarginMin >= CFG.warnLightBufferMin) {
      status = "warn";
      lightText = "+" + lightMarginMin + "m prima del tramonto";
    } else if (lightMarginMin >= -32) {
      status = "danger";
      lightText = "Al limite crepuscolo (serve torcia)";
    } else {
      status = "danger";
      lightText = "Oltre il buio · anticipa o accorcia";
    }

    return {
      sanLucaArrivalMin,
      sanLucaDepartMin,
      finishMin,
      lightMarginMin,
      status,
      lightText
    };
  }

  function getRouteColor(route) {
    return state.theme === "sun" ? route.colorLight : route.colorDark;
  }

  function getActiveRoute() {
    return DATA.routes.find((r) => r.id === state.routeId) || DATA.routes[0];
  }

  function getPhoto(wpId) {
    const photos = window.BONO_PHOTOS;
    if (!photos || !photos.items) return null;
    const key = (photos.aliases && photos.aliases[wpId]) || wpId;
    return photos.items[key] || null;
  }

  function buildPhotoCredit(photo, cls) {
    const creditEl = document.createElement("div");
    if (cls) creditEl.className = cls;
    const prefix = document.createTextNode("Foto: ");
    const authorLink = document.createElement("a");
    authorLink.href = photo.credit.sourceUrl;
    authorLink.target = "_blank";
    authorLink.rel = "noopener noreferrer";
    authorLink.textContent = photo.credit.author;
    const sep = document.createTextNode(" · ");
    const licLink = document.createElement("a");
    licLink.href = photo.credit.licenseUrl;
    licLink.target = "_blank";
    licLink.rel = "noopener noreferrer";
    licLink.textContent = photo.credit.license;
    creditEl.append(prefix, authorLink, sep, licLink);
    return creditEl;
  }

  /* -------------------- 1b. PhotoLightbox (<dialog>) -------------------- */
  const PhotoLightbox = (function () {
    const dialog = document.getElementById("photo-lightbox");
    const titleEl = document.getElementById("photo-lightbox-title");
    const imgEl = document.getElementById("photo-lightbox-img");
    const captionEl = document.getElementById("photo-lightbox-caption");
    const creditEl = document.getElementById("photo-lightbox-credit");
    const closeBtn = document.getElementById("photo-lightbox-close");

    if (dialog && closeBtn) {
      closeBtn.addEventListener("click", () => dialog.close());

      if (!("closedBy" in HTMLDialogElement.prototype)) {
        const isOutside = (e) => {
          const r = dialog.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutside = false;
        dialog.addEventListener("pointerdown", (e) => {
          pressedOutside = isOutside(e);
        });
        dialog.addEventListener("pointerup", (e) => {
          if (pressedOutside && isOutside(e)) dialog.close();
          pressedOutside = false;
        });
      }
    }

    if (imgEl) {
      imgEl.addEventListener("error", () => {
        if (!imgEl.dataset.fallbackApplied && imgEl.dataset.src640) {
          imgEl.dataset.fallbackApplied = "1";
          imgEl.removeAttribute("srcset");
          imgEl.removeAttribute("sizes");
          imgEl.src = imgEl.dataset.src640;
        }
      });
    }

    function open(wpName, photo) {
      if (!dialog || !photo) return;
      titleEl.textContent = wpName;
      imgEl.dataset.fallbackApplied = "";
      imgEl.dataset.src640 = photo.src640;
      imgEl.src = photo.src640;
      imgEl.srcset = `${photo.src640} 640w, ${photo.src1280} 1280w`;
      imgEl.sizes = "100vw";
      imgEl.alt = photo.alt || "";
      captionEl.textContent = photo.caption || "";
      creditEl.replaceChildren(buildPhotoCredit(photo, ""));
      dialog.showModal();
    }

    return { open };
  })();

  /* -------------------- 2. ThemeManager -------------------- */
  const ThemeManager = (function () {
    const btn = document.getElementById("theme-toggle");
    const label = document.getElementById("theme-toggle-label");
    const metaTheme = document.getElementById("meta-theme-color");

    function apply(theme, persist) {
      state.theme = theme === "sun" ? "sun" : "dark";
      document.documentElement.dataset.theme = state.theme;
      btn.setAttribute("aria-pressed", String(state.theme === "sun"));
      label.textContent = state.theme === "sun" ? "Dark" : "Sole";
      if (metaTheme) {
        metaTheme.setAttribute("content", state.theme === "sun" ? "#F7F2E8" : "#120E0D");
      }
      if (persist) {
        try {
          localStorage.setItem("bonov26_theme", state.theme);
        } catch (e) {}
      }
      if (window.BONO && window.BONO.onThemeChange) {
        window.BONO.onThemeChange();
      }
    }

    btn.addEventListener("click", function () {
      apply(state.theme === "dark" ? "sun" : "dark", true);
    });

    apply(state.theme, false);
    return { apply };
  })();

  /* -------------------- 3. LightWindowBar -------------------- */
  const LightWindowBar = (function () {
    const WIN_START = 11 * 60; // 11:00
    const WIN_END = 17 * 60 + 30; // 17:30
    const SPAN = WIN_END - WIN_START;

    const segClimb = document.getElementById("lw-seg-climb");
    const segStop = document.getElementById("lw-seg-stop");
    const segExt = document.getElementById("lw-seg-ext");
    const sunsetLine = document.getElementById("lw-sunset-line");
    const twilightBand = document.getElementById("lw-twilight");

    const climbText = document.getElementById("lw-climb-time");
    const stopText = document.getElementById("lw-stop-time");
    const extText = document.getElementById("lw-ext-time");
    const extDot = document.getElementById("lw-ext-dot");
    const heroBadge = document.getElementById("hero-light-badge");

    function pct(min) {
      return Math.max(0, Math.min(100, ((min - WIN_START) / SPAN) * 100));
    }

    function setSeg(el, start, end) {
      const left = pct(start);
      const right = pct(end);
      el.style.left = left.toFixed(2) + "%";
      el.style.width = Math.max(0, right - left).toFixed(2) + "%";
    }

    function update(route, timing) {
      const sunsetMin = toMin(CFG.sunsetTime);
      const twilightMin = toMin(CFG.civilTwilightTime);

      sunsetLine.style.left = pct(sunsetMin).toFixed(2) + "%";
      twilightBand.style.left = pct(sunsetMin).toFixed(2) + "%";
      twilightBand.style.width = (pct(twilightMin) - pct(sunsetMin)).toFixed(2) + "%";

      setSeg(segClimb, state.startMin, timing.sanLucaArrivalMin);
      setSeg(segStop, timing.sanLucaArrivalMin, timing.sanLucaDepartMin);
      setSeg(segExt, timing.sanLucaDepartMin, timing.finishMin);

      const color = getRouteColor(route);
      segExt.style.backgroundColor = color;
      extDot.style.backgroundColor = color;

      climbText.textContent = fromMin(state.startMin) + "–" + fromMin(timing.sanLucaArrivalMin);
      stopText.textContent = state.stopMin + "m";
      extText.textContent = fromMin(timing.sanLucaDepartMin) + "–" + fromMin(timing.finishMin);

      heroBadge.textContent = timing.lightText;
      heroBadge.className = "light-window__status badge badge--" + timing.status;
    }

    return { update };
  })();

  /* -------------------- 4. ElevationChart (SVG) -------------------- */
  const ElevationChart = (function () {
    const SVG_NS = "http://www.w3.org/2000/svg";
    const container = document.getElementById("elevation-chart");
    const tooltip = document.getElementById("elevation-tooltip");
    // Larghezza del viewBox = larghezza reale del contenitore (max 680): così testi e
    // aree di tocco restano in pixel veri anche a 375px invece di rimpicciolirsi del 50%.
    let W = 680;
    let H = 220;
    const PAD = { top: 22, right: 14, bottom: 30, left: 40 };
    let lastRoute = null;
    let lastWidth = 0;

    function el(tag, attrs, parent) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const k in attrs) {
        node.setAttribute(k, String(attrs[k]));
      }
      if (parent) parent.appendChild(node);
      return node;
    }

    function render(route) {
      lastRoute = route;
      container.replaceChildren();
      const pts = route.elevationProfile;
      if (!pts || pts.length < 2) return;

      const cw = Math.round(container.clientWidth || 680);
      lastWidth = cw;
      W = Math.max(260, Math.min(680, cw));
      H = W < 480 ? 200 : 220;

      const maxKm = pts[pts.length - 1].km;
      const minEle = 40;
      const maxEle = 310;
      const plotW = W - PAD.left - PAD.right;
      const plotH = H - PAD.top - PAD.bottom;

      const xOf = (km) => PAD.left + (km / maxKm) * plotW;
      const yOf = (ele) => PAD.top + plotH - ((ele - minEle) / (maxEle - minEle)) * plotH;

      const svg = el("svg", {
        viewBox: `0 0 ${W} ${H}`,
        role: "img",
        "aria-label": `Profilo altimetrico ${route.fullTitle}`
      }, container);

      const color = getRouteColor(route);
      const defs = el("defs", {}, svg);
      const grad = el("linearGradient", { id: "ext-grad", x1: "0", y1: "0", x2: "0", y2: "1" }, defs);
      el("stop", { offset: "0%", "stop-color": color, "stop-opacity": "0.42" }, grad);
      el("stop", { offset: "100%", "stop-color": color, "stop-opacity": "0.04" }, grad);

      // Grid lines
      [50, 150, 250, 300].forEach((ele) => {
        const y = yOf(ele);
        el("line", {
          x1: PAD.left, y1: y, x2: W - PAD.right, y2: y,
          stroke: "currentColor", "stroke-opacity": "0.14", "stroke-dasharray": "3 4"
        }, svg);
        const label = el("text", {
          x: PAD.left - 8, y: y + 4,
          "text-anchor": "end", fill: "currentColor", "fill-opacity": "0.6",
          "font-size": "11", "font-family": "var(--font-mono)"
        }, svg);
        label.textContent = ele + "m";
      });

      // Split shared (<= 4.8 km) vs extension (>= 4.8 km)
      const sanLucaIdx = pts.findIndex((p) => p.waypointId === "san-luca");
      const splitIdx = sanLucaIdx > 0 ? sanLucaIdx : Math.floor(pts.length / 2);
      const baseY = yOf(minEle);

      function buildAreaPath(slice) {
        const d = slice.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.km).toFixed(1)},${yOf(p.eleM).toFixed(1)}`).join(" ");
        const last = slice[slice.length - 1];
        const first = slice[0];
        return `${d} L${xOf(last.km).toFixed(1)},${baseY.toFixed(1)} L${xOf(first.km).toFixed(1)},${baseY.toFixed(1)} Z`;
      }

      el("path", {
        d: buildAreaPath(pts.slice(0, splitIdx + 1)),
        fill: "var(--accent)",
        "fill-opacity": "0.18"
      }, svg);

      el("path", {
        d: buildAreaPath(pts.slice(splitIdx)),
        fill: "url(#ext-grad)"
      }, svg);

      // Linea del profilo: terracotta sul Tratto 1 condiviso, colore dell'opzione sull'estensione
      const lineD = (slice) => slice.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.km).toFixed(1)},${yOf(p.eleM).toFixed(1)}`).join(" ");
      [[pts.slice(0, splitIdx + 1), "var(--accent)"], [pts.slice(splitIdx), color]].forEach(([slice, stroke]) => {
        el("path", {
          d: lineD(slice),
          fill: "none",
          stroke,
          "stroke-width": "3",
          "stroke-linecap": "round",
          "stroke-linejoin": "round"
        }, svg);
      });

      // San Luca vertical marker
      const sl = pts[splitIdx];
      const slX = xOf(sl.km);
      el("line", {
        x1: slX, y1: PAD.top, x2: slX, y2: baseY,
        stroke: "var(--accent)", "stroke-width": "1.2", "stroke-dasharray": "4 3"
      }, svg);

      const slLbl = el("text", {
        x: slX, y: PAD.top - 8,
        "text-anchor": "middle", fill: "var(--accent)",
        "font-size": "11", "font-weight": "700"
      }, svg);
      slLbl.textContent = `San Luca (${sl.eleM} m)`;

      // Bottom km ticks
      [0, sl.km, maxKm].forEach((km, idx) => {
        const lbl = el("text", {
          x: xOf(km), y: H - 8,
          "text-anchor": idx === 0 ? "start" : idx === 2 ? "end" : "middle",
          fill: "currentColor", "fill-opacity": "0.65",
          "font-size": "11", "font-family": "var(--font-mono)"
        }, svg);
        lbl.textContent = formatKm(km);
      });

      // Interactive waypoint nodes
      pts.forEach((p) => {
        if (!p.waypointId) return;
        const wp = route.waypoints.find((w) => w.id === p.waypointId);
        if (!wp) return;

        const cx = xOf(p.km);
        const cy = yOf(p.eleM);
        const g = el("g", {
          class: "ele-node",
          role: "button",
          tabindex: "0",
          "aria-label": `${wp.name}, km ${wp.km}, quota ${wp.eleM} metri`
        }, svg);

        el("circle", { cx, cy, r: 22, fill: "transparent" }, g); // 44px di area tattile
        el("circle", {
          class: "ele-dot",
          cx, cy, r: 4.5,
          fill: wp.afterSanLuca ? color : "var(--accent)",
          stroke: "var(--bg)",
          "stroke-width": "2"
        }, g);

        function activate() {
          svg.querySelectorAll(".ele-node.is-active").forEach((n) => n.classList.remove("is-active"));
          g.classList.add("is-active");
          const wpTime = wp.afterSanLuca
            ? state.startMin + wp.walkMinFromStart + state.stopMin
            : state.startMin + wp.walkMinFromStart;
          tooltip.textContent = `${wp.name} · ${formatKm(wp.km)} · ${wp.eleM} m · ~${fromMin(wpTime)}`;
          MapEngine.focusWaypoint(wp.id);
        }

        g.addEventListener("click", activate);
        g.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            activate();
          }
        });
      });
    }

    // Ridisegna quando cambia la larghezza (rotazione telefono, resize finestra)
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => {
        const cw = Math.round(container.clientWidth);
        if (lastRoute && cw && Math.abs(cw - lastWidth) > 8) render(lastRoute);
      }).observe(container);
    }

    return { render };
  })();

  /* -------------------- 5. MapEngine (Leaflet + MyMaps) -------------------- */
  const MapEngine = (function () {
    const mapEl = document.getElementById("map");
    const viewport = document.getElementById("map-viewport");
    const legendEl = document.getElementById("map-legend");
    const toastEl = document.getElementById("map-toast");

    const btnAll = document.getElementById("btn-map-all");
    const btnPois = document.getElementById("btn-map-pois");
    const btnTopo = document.getElementById("btn-map-topo");
    const btnGps = document.getElementById("btn-map-gps");
    const btnRecenter = document.getElementById("btn-map-recenter");
    const btnExpand = document.getElementById("btn-map-expand");
    const unlockOverlay = document.getElementById("map-unlock-overlay");
    const lockBtn = document.getElementById("map-lock-btn");
    const closeFsBtn = document.getElementById("map-close-fullscreen");

    const engineSwitch = document.getElementById("map-engine-switch");
    const leafletPanel = document.getElementById("leaflet-panel");
    const mymapsPanel = document.getElementById("mymaps-panel");
    const mymapsIframe = document.getElementById("mymaps-iframe");

    let map = null;
    let baseLayer = null;
    let tracksLayer = null;
    let markersLayer = null;
    let poisLayer = null;
    let gpsLayer = null;
    let gpsWatchId = null;
    let gpsCenteredOnce = false;
    let markerMap = {};
    let toastTimer = null;

    function showToast(msg) {
      toastEl.textContent = msg;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.hidden = true;
      }, 3600);
    }

    // Nota QA (nov 2026): le basemap CARTO (dark_all / voyager) ora rispondono con tile
    // "API KEY REQUIRED". Si usa quindi la mappa OpenStreetMap standard (nessuna chiave),
    // scurita via CSS in modalità Dark (classe .map--dark-tiles), e OpenTopoMap per il Topo.
    function getTileUrl() {
      if (state.topoMode) {
        return {
          url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
          attr: "&copy; OpenStreetMap, SRTM | &copy; OpenTopoMap (CC-BY-SA)",
          maxNativeZoom: 17
        };
      }
      return {
        url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        attr: "&copy; OpenStreetMap",
        maxNativeZoom: 19
      };
    }

    function applyBaseLayer() {
      if (!map) return;
      if (baseLayer) map.removeLayer(baseLayer);
      const spec = getTileUrl();
      mapEl.classList.toggle("map--dark-tiles", state.theme === "dark" && !state.topoMode);
      baseLayer = L.tileLayer(spec.url, {
        maxZoom: 18,
        maxNativeZoom: spec.maxNativeZoom,
        attribution: spec.attr,
        crossOrigin: true
      }).addTo(map);
    }

    function buildPopupNode(wp, idx) {
      const box = document.createElement("div");
      box.className = "bono-popup";
      const photo = getPhoto(wp.id);
      if (photo) {
        const img = document.createElement("img");
        img.className = "popup-photo";
        img.src = photo.src640;
        img.width = photo.width;
        img.height = photo.height;
        img.alt = photo.alt;
        img.loading = "lazy";
        img.decoding = "async";
        const creditEl = buildPhotoCredit(photo, "popup-photo-credit");
        img.addEventListener("error", () => {
          img.remove();
          creditEl.remove();
        });
        box.append(img, creditEl);
      }
      const title = document.createElement("strong");
      title.textContent = (idx + 1) + ". " + wp.name;
      const meta = document.createElement("div");
      meta.textContent = `${formatKm(wp.km)} · ${wp.eleM} m`;
      const desc = document.createElement("div");
      desc.textContent = wp.detail;
      box.append(title, meta, desc);
      return box;
    }

    function renderFallback() {
      mapEl.replaceChildren();
      const wrap = document.createElement("div");
      wrap.className = "map-fallback";
      const p = document.createElement("p");
      p.textContent = "Mappa offline o CDN non raggiungibile. Puoi aprire direttamente i percorsi su Google Maps:";
      wrap.appendChild(p);
      DATA.routes.forEach((r) => {
        const a = document.createElement("a");
        a.className = "btn btn--secondary btn--sm";
        a.href = r.gmapsUrlFull;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = `Opzione ${r.code} · ${r.shortTitle} (${formatKm(r.distanceKm)})`;
        wrap.appendChild(a);
      });
      mapEl.appendChild(wrap);
      unlockOverlay.hidden = true;
      // Senza Leaflet i controlli mappa non avrebbero effetto: li nascondiamo
      const toolbar = document.querySelector(".map-toolbar");
      if (toolbar) toolbar.hidden = true;
    }

    function init() {
      if (CFG.googleMyMapsId && CFG.googleMyMapsId.trim() !== "") {
        engineSwitch.hidden = false;
        engineSwitch.querySelectorAll("button").forEach((b) => {
          b.addEventListener("click", () => {
            const mode = b.dataset.mapmode;
            engineSwitch.querySelectorAll("button").forEach((x) => x.classList.toggle("is-active", x === b));
            if (mode === "mymaps") {
              leafletPanel.hidden = true;
              mymapsPanel.hidden = false;
              if (!mymapsIframe.src) {
                mymapsIframe.src = "https://www.google.com/maps/d/embed?mid=" + encodeURIComponent(CFG.googleMyMapsId.trim());
              }
            } else {
              mymapsPanel.hidden = true;
              leafletPanel.hidden = false;
              if (map) map.invalidateSize();
            }
          });
        });
      }

      if (typeof L === "undefined") {
        renderFallback();
        return;
      }

      map = L.map("map", {
        scrollWheelZoom: false,
        dragging: !state.mapLocked
      }).setView([44.484, 11.318], 13);

      applyBaseLayer();
      tracksLayer = L.layerGroup().addTo(map);
      markersLayer = L.layerGroup().addTo(map);
      poisLayer = L.layerGroup().addTo(map);
      gpsLayer = L.layerGroup().addTo(map);
      renderParking();

      if (state.mapLocked) {
        unlockOverlay.hidden = false;
      }
    }

    function renderLegend() {
      legendEl.replaceChildren();
      DATA.routes.forEach((r) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "legend-btn" + (r.id === state.routeId ? " is-active" : "");
        const dot = document.createElement("i");
        dot.className = "dot";
        dot.style.backgroundColor = getRouteColor(r);
        btn.append(dot, `${r.code} · ${r.shortTitle}`);
        btn.addEventListener("click", () => RouteView.select(r.id));
        legendEl.appendChild(btn);
      });
    }

    function renderRoutes(shouldFit) {
      renderLegend();
      if (!map || !tracksLayer || !markersLayer) return;

      tracksLayer.clearLayers();
      markersLayer.clearLayers();
      markerMap = {};

      const active = getActiveRoute();

      // Ghost tracks first (so active stays on top)
      if (state.showAllTracks) {
        DATA.routes.forEach((r) => {
          if (r.id === active.id) return;
          const ghostColor = getRouteColor(r);
          const full = [...r.trackShared, ...r.trackExtension.slice(1)];
          L.polyline(full, {
            color: ghostColor,
            weight: 3,
            dashArray: "6 6",
            opacity: 0.55,
            interactive: false
          }).addTo(tracksLayer);
          // Fascia invisibile larga 18px: una linea tratteggiata da 3px è quasi impossibile da toccare col dito
          const hit = L.polyline(full, { color: ghostColor, weight: 18, opacity: 0 }).addTo(tracksLayer);
          hit.bindTooltip(`Opzione ${r.code} · ${r.shortTitle}`, { sticky: true });
          hit.on("click", () => RouteView.select(r.id));
        });
      }

      // Active shared leg + extension leg
      const activeColor = getRouteColor(active);
      L.polyline(active.trackShared, {
        color: state.theme === "sun" ? "#B83E1A" : "#E07046",
        weight: 4.5,
        opacity: 0.9
      }).addTo(tracksLayer);

      L.polyline(active.trackExtension, {
        color: activeColor,
        weight: 5,
        opacity: 0.96
      }).addTo(tracksLayer);

      // Markers
      active.waypoints.forEach((wp, idx) => {
        const bg = wp.afterSanLuca ? activeColor : (state.theme === "sun" ? "#B83E1A" : "#E07046");
        const markerEl = document.createElement("div");
        markerEl.className = "bono-marker";
        markerEl.style.background = bg;
        markerEl.style.color = state.theme === "sun" ? "#FFFFFF" : "#120E0D";
        markerEl.textContent = String(idx + 1);
        const icon = L.divIcon({
          className: "",
          html: markerEl,
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        });
        const m = L.marker([wp.lat, wp.lng], { icon }).addTo(markersLayer);
        m.bindPopup(buildPopupNode(wp, idx));
        markerMap[wp.id] = m;
      });

      if (shouldFit) {
        const allCoords = [...active.trackShared, ...active.trackExtension];
        // Il parcheggio resta sempre nell'inquadratura
        if (DATA.parking) allCoords.push([DATA.parking.lat, DATA.parking.lng]);
        map.fitBounds(allCoords, { padding: [26, 26] });
      }
      renderPois();
    }

    // Parcheggio: marker fisso con "P" blu segnaletica, indipendente dall'opzione scelta
    function renderParking() {
      const p = DATA.parking;
      if (!map || !p) return;
      const el = document.createElement("div");
      el.className = "parking-marker";
      el.textContent = "P";
      const icon = L.divIcon({
        className: "",
        html: el,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16]
      });
      const markerLabel = `Parcheggio · ${p.name}`;
      const m = L.marker([p.lat, p.lng], {
        icon,
        title: markerLabel,
        alt: markerLabel,
        zIndexOffset: 1000
      }).addTo(map);

      const box = document.createElement("div");
      box.className = "bono-popup";
      const title = document.createElement("strong");
      title.textContent = p.name;
      const addr = document.createElement("div");
      addr.textContent = p.address;
      box.append(title, addr);
      if (p.note) {
        const note = document.createElement("div");
        note.textContent = p.note;
        box.appendChild(note);
      }
      const dest = encodeURIComponent(p.navQuery);
      const linksWrap = document.createElement("div");
      linksWrap.style.display = "flex";
      linksWrap.style.gap = "0.75rem";
      linksWrap.style.flexWrap = "wrap";
      [
        { label: "In auto ↗", mode: "driving" },
        { label: "A piedi ↗", mode: "walking" }
      ].forEach(({ label, mode }) => {
        const link = document.createElement("a");
        link.href = `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=${mode}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = label;
        linksWrap.appendChild(link);
      });
      box.appendChild(linksWrap);
      m.bindPopup(box);
    }

    const POI_CAT_META = {
      water: { label: "Acqua", glyph: "💧" },
      wc: { label: "WC pubblico", glyph: "WC" },
      bar: { label: "Bar", glyph: "☕" },
      transit: { label: "Bus / Treno", glyph: "🚌" }
    };

    function buildPoiPopupNode(poi) {
      const box = document.createElement("div");
      box.className = "poi-popup";

      const catInfo = POI_CAT_META[poi.cat] || { label: poi.cat, glyph: "•" };
      const title = document.createElement("strong");
      title.textContent = poi.name;

      const catLine = document.createElement("div");
      catLine.className = "poi-popup__meta";
      catLine.textContent = `${catInfo.label} · a ~${poi.distM} m dal percorso`;

      box.append(title, catLine);

      if (poi.opening_hours || poi.fee) {
        const extra = document.createElement("div");
        extra.className = "poi-popup__extra";
        const parts = [];
        if (poi.opening_hours) parts.push("Orari: " + poi.opening_hours);
        if (poi.fee) parts.push("Accesso: " + (poi.fee === "yes" ? "a pagamento" : poi.fee === "no" ? "gratuito" : poi.fee));
        extra.textContent = parts.join(" · ");
        box.appendChild(extra);
      }

      const link = document.createElement("a");
      link.className = "poi-popup__link";
      link.href = `https://www.google.com/maps/dir/?api=1&destination=${poi.lat},${poi.lng}&travelmode=walking`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Portami qui ↗";

      const attr = document.createElement("div");
      attr.className = "poi-popup__attr";
      attr.textContent = "© OpenStreetMap (ODbL)";

      box.append(link, attr);
      return box;
    }

    function renderPois() {
      if (!map || !poisLayer) return;
      poisLayer.clearLayers();
      if (!state.showPois) return;
      const pois = window.BONO_POIS;
      if (!pois || !Array.isArray(pois.items)) return;

      const active = getActiveRoute();
      pois.items.forEach((poi) => {
        if (!Array.isArray(poi.routes) || !poi.routes.includes(active.code)) return;
        const catInfo = POI_CAT_META[poi.cat] || { label: poi.cat, glyph: "•" };
        const el = document.createElement("div");
        el.className = `poi-marker poi-marker--${poi.cat}`;
        el.textContent = catInfo.glyph;
        const icon = L.divIcon({
          className: "",
          html: el,
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        });
        const m = L.marker([poi.lat, poi.lng], { icon }).addTo(poisLayer);
        m.bindPopup(buildPoiPopupNode(poi));
      });
    }

    function focusWaypoint(wpId) {
      if (!map || !markerMap[wpId]) return;
      const m = markerMap[wpId];
      map.panTo(m.getLatLng(), { animate: true });
      m.openPopup();
    }

    function setMapLock(locked) {
      state.mapLocked = locked;
      if (!map) return;
      if (locked) {
        map.dragging.disable();
        unlockOverlay.hidden = false;
        lockBtn.hidden = true;
      } else {
        map.dragging.enable();
        unlockOverlay.hidden = true;
        lockBtn.hidden = viewport.classList.contains("is-fullscreen");
      }
    }

    unlockOverlay.addEventListener("click", () => setMapLock(false));
    lockBtn.addEventListener("click", () => setMapLock(true));

    btnAll.addEventListener("click", () => {
      state.showAllTracks = !state.showAllTracks;
      btnAll.setAttribute("aria-pressed", String(state.showAllTracks));
      renderRoutes(false);
    });

    if (btnPois) {
      btnPois.addEventListener("click", () => {
        state.showPois = !state.showPois;
        btnPois.setAttribute("aria-pressed", String(state.showPois));
        renderPois();
      });
    }

    btnTopo.addEventListener("click", () => {
      state.topoMode = !state.topoMode;
      btnTopo.setAttribute("aria-pressed", String(state.topoMode));
      btnTopo.textContent = state.topoMode ? "Stile: Topo" : "Stile: Standard";
      applyBaseLayer();
    });

    btnRecenter.addEventListener("click", () => renderRoutes(true));

    function toggleFullscreen(forceClose) {
      const expand = forceClose ? false : !viewport.classList.contains("is-fullscreen");
      viewport.classList.toggle("is-fullscreen", expand);
      btnExpand.setAttribute("aria-pressed", String(expand));
      closeFsBtn.hidden = !expand;
      if (expand) {
        setMapLock(false);
      } else if (window.matchMedia("(pointer: coarse)").matches) {
        setMapLock(true);
      }
      if (map) {
        setTimeout(() => map.invalidateSize(), 60);
      }
    }

    btnExpand.addEventListener("click", () => toggleFullscreen(false));
    closeFsBtn.addEventListener("click", () => toggleFullscreen(true));

    btnGps.addEventListener("click", () => {
      if (!map) return;
      if (state.gpsActive) {
        if (gpsWatchId !== null && navigator.geolocation) {
          navigator.geolocation.clearWatch(gpsWatchId);
        }
        gpsWatchId = null;
        state.gpsActive = false;
        gpsLayer.clearLayers();
        btnGps.setAttribute("aria-pressed", "false");
        return;
      }

      if (!navigator.geolocation) {
        showToast("GPS non disponibile su questo dispositivo");
        return;
      }

      state.gpsActive = true;
      gpsCenteredOnce = false;
      btnGps.setAttribute("aria-pressed", "true");
      showToast("Ricerca posizione GPS...");

      gpsWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          const ll = [pos.coords.latitude, pos.coords.longitude];
          gpsLayer.clearLayers();
          L.circle(ll, {
            radius: Math.min(pos.coords.accuracy, 150),
            color: "#3B82F6",
            weight: 1,
            fillOpacity: 0.14
          }).addTo(gpsLayer);
          const pulseEl = document.createElement("div");
          pulseEl.className = "gps-pulse";
          const pulseIcon = L.divIcon({
            className: "",
            html: pulseEl,
            iconSize: [16, 16],
            iconAnchor: [8, 8]
          });
          L.marker(ll, { icon: pulseIcon }).addTo(gpsLayer);
          if (!gpsCenteredOnce) {
            map.setView(ll, 15);
            gpsCenteredOnce = true;
          }
        },
        () => {
          showToast("Posizione non disponibile o permesso negato");
          state.gpsActive = false;
          btnGps.setAttribute("aria-pressed", "false");
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
      );
    });

    init();
    return {
      renderRoutes,
      focusWaypoint,
      onThemeChange: function () {
        applyBaseLayer();
        renderRoutes(false);
      }
    };
  })();

  /* -------------------- 6. RouteView & Simulator -------------------- */
  const RouteView = (function () {
    const tabsContainer = document.getElementById("route-tabs");
    const tableBody = document.getElementById("compare-table-body");

    const detailBadge = document.getElementById("detail-badge");
    const detailTitle = document.getElementById("detail-title");
    const detailTagline = document.getElementById("detail-tagline");
    const detailLightBadge = document.getElementById("detail-light-badge");
    const detailDistance = document.getElementById("detail-distance");
    const detailElevation = document.getElementById("detail-elevation");
    const detailDuration = document.getElementById("detail-duration");
    const detailEta = document.getElementById("detail-eta");
    const detailSummary = document.getElementById("detail-summary");
    const detailWaypoints = document.getElementById("detail-waypoints");
    const detailReturnTitle = document.getElementById("detail-return-title");
    const detailReturnSummary = document.getElementById("detail-return-summary");
    const detailTransitLink = document.getElementById("detail-transit-link");
    const detailWarningText = document.getElementById("detail-warning-text");
    const ctaFull = document.getElementById("cta-gmaps-full");
    const ctaSanLuca = document.getElementById("cta-gmaps-sanluca");

    const satTimeline = document.getElementById("saturday-timeline");
    const sunTimeline = document.getElementById("sunday-timeline");

    const stickyDot = document.getElementById("sticky-dot");
    const stickyTitle = document.getElementById("sticky-title");
    const stickyEta = document.getElementById("sticky-eta");
    const stickyGmaps = document.getElementById("sticky-gmaps");

    function renderSunday() {
      sunTimeline.replaceChildren();
      DATA.sundayPlan.forEach((item) => {
        const li = document.createElement("li");
        const t = document.createElement("time");
        t.textContent = item.time;
        const wrap = document.createElement("div");
        const st = document.createElement("strong");
        st.textContent = item.title;
        const p = document.createElement("p");
        p.textContent = item.desc;
        wrap.append(st, p);
        li.append(t, wrap);
        sunTimeline.appendChild(li);
      });
    }

    function renderSaturday(route, timing) {
      satTimeline.replaceChildren();
      const P = DATA.parking;
      const rows = [];

      if (P && P.walkToLodging && P.walkLodgingToStart) {
        const f5 = (m) => Math.floor(m / 5) * 5;
        const esco = f5(state.startMin - P.walkLodgingToStart.min);
        const inAlloggio = esco - P.lodgingStopMin;
        const arrivoAuto = f5(inAlloggio - P.walkToLodging.min - P.parkMin);
        const kmToLodging = P.walkToLodging.km.toFixed(1).replace(".", ",");
        const kmToStart = P.walkLodgingToStart.km.toFixed(1).replace(".", ",");
        let lodgingDesc = "Si lasciano i bagagli e si esce subito.";
        if (P.lodgingOpenTime && inAlloggio < toMin(P.lodgingOpenTime)) {
          lodgingDesc += ` Attenzione: l'alloggio è accessibile dalle ${P.lodgingOpenTime}, con questa partenza si arriva prima.`;
        }

        rows.push(
          {
            time: "~" + fromMin(arrivoAuto),
            title: `Arrivo al ${P.name}`,
            desc: `Si lascia l'auto, che resta qui fino a domenica, poi ~${P.walkToLodging.min} min a piedi (${kmToLodging} km) con i bagagli fino all'alloggio.`
          },
          {
            time: "~" + fromMin(inAlloggio),
            title: "All'alloggio, posa bagagli",
            desc: lodgingDesc
          },
          {
            time: "~" + fromMin(esco),
            title: "A piedi verso Piazza Maggiore",
            desc: `~${P.walkLodgingToStart.min} min a piedi (${kmToStart} km) dall'alloggio.`
          }
        );
      }

      rows.push(
        { time: fromMin(state.startMin), title: "Partenza a piedi da Piazza Maggiore", desc: "Via d'Azeglio, Via Saragozza, Porta Saragozza e poi il Portico di San Luca." },
        { time: "~" + fromMin(timing.sanLucaArrivalMin), title: "Santuario di San Luca", desc: `In cima al Colle della Guardia: vista e sosta di ${state.stopMin} min.` },
        {
          time: `${fromMin(timing.sanLucaDepartMin)}–${fromMin(timing.finishMin)}`,
          title: `Opzione ${route.code} · ${route.shortTitle}`,
          desc: `${route.returnType} (${timing.lightText}).`
        }
      );

      const w = P && P.walkBackToLodging ? P.walkBackToLodging[route.id] : null;
      if (w) {
        if (w.mode === "walk") {
          const km = w.km.toFixed(1).replace(".", ",");
          rows.push({
            time: "~" + fromMin(timing.finishMin + w.min),
            title: "Rientro a piedi all'alloggio",
            desc: `~${w.min} min a piedi (${km} km) da ${w.from}.`
          });
        } else if (w.mode === "transit") {
          rows.push({
            time: "~" + fromMin(timing.finishMin + w.min),
            title: "Rientro all'alloggio con i mezzi",
            desc: `In ${w.via} fino in centro e ultimo tratto a piedi, ~${w.min} min in tutto. Orari dal link dell'Opzione A.`
          });
        }
      }

      rows.push({ time: "~19:00", title: "Spuntino/cena", desc: "Degustazione di prosciutti crudi e stagionature di parmigiano." });

      rows.forEach((item) => {
        const li = document.createElement("li");
        const t = document.createElement("time");
        t.textContent = item.time;
        const wrap = document.createElement("div");
        const st = document.createElement("strong");
        st.textContent = item.title;
        const p = document.createElement("p");
        p.textContent = item.desc;
        wrap.append(st, p);
        li.append(t, wrap);
        satTimeline.appendChild(li);
      });
    }

    function renderTabsAndTable() {
      tabsContainer.replaceChildren();
      tableBody.replaceChildren();

      DATA.routes.forEach((r) => {
        const timing = computeRouteTiming(r, state.startMin, state.stopMin);
        const color = getRouteColor(r);
        const active = r.id === state.routeId;

        // Card tab
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "route-card-tab" + (active ? " is-active" : "");
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(active));
        btn.setAttribute("aria-controls", "route-detail-panel");
        btn.id = "route-tab-" + r.id;
        btn.tabIndex = active ? 0 : -1;
        btn.dataset.route = r.id;
        btn.style.setProperty("--tab-color", color);

        const top = document.createElement("div");
        top.className = "route-card-tab__top";
        const code = document.createElement("span");
        code.className = "route-card-tab__code";
        code.textContent = `Opzione ${r.code}`;
        const badge = document.createElement("span");
        badge.className = "route-card-tab__badge";
        badge.textContent = r.badge;
        top.append(code, badge);

        const title = document.createElement("h3");
        title.className = "route-card-tab__title";
        title.textContent = r.shortTitle;

        const metrics = document.createElement("div");
        metrics.className = "route-card-tab__metrics mono";
        metrics.textContent = `${formatKm(r.distanceKm)} · +${r.elevationGainM}m · ${formatDuration(r.walkMinutesTotal)}`;

        const bottom = document.createElement("div");
        bottom.className = "route-card-tab__bottom";
        const eta = document.createElement("span");
        eta.className = "mono";
        eta.textContent = `Arrivo ~${fromMin(timing.finishMin)}`;
        const light = document.createElement("span");
        light.className = `badge badge--${timing.status}`;
        light.textContent = timing.status === "ok" ? "Luce OK" : timing.status === "warn" ? "Al limite" : "Attenzione";
        bottom.append(eta, light);

        btn.append(top, title, metrics, bottom);
        btn.addEventListener("click", () => select(r.id));
        tabsContainer.appendChild(btn);

        // Table row
        const tr = document.createElement("tr");
        if (active) tr.className = "is-selected";
        tr.style.setProperty("--row-color", color);
        tr.addEventListener("click", () => select(r.id));

        const cells = [
          { text: `${r.code} · ${r.shortTitle}`, cls: "" },
          { text: formatKm(r.distanceKm), cls: "mono" },
          { text: `+${r.elevationGainM} m`, cls: "mono" },
          { text: formatDuration(r.walkMinutesTotal), cls: "mono" },
          { text: `~${fromMin(timing.finishMin)}`, cls: "mono" },
          { text: timing.lightText, cls: `badge badge--${timing.status}`, isBadge: true },
          { text: r.returnType, cls: "" }
        ];

        cells.forEach((c) => {
          const td = document.createElement("td");
          if (c.isBadge) {
            const span = document.createElement("span");
            span.className = c.cls;
            span.textContent = c.text;
            td.appendChild(span);
          } else {
            if (c.cls) td.className = c.cls;
            td.textContent = c.text;
          }
          tr.appendChild(td);
        });
        tableBody.appendChild(tr);
      });
    }

    function renderDetail() {
      const r = getActiveRoute();
      const timing = computeRouteTiming(r, state.startMin, state.stopMin);
      const color = getRouteColor(r);

      document.getElementById("route-detail-panel").setAttribute("aria-labelledby", "route-tab-" + r.id);
      detailBadge.textContent = `Opzione ${r.code} · ${r.badge}`;
      detailBadge.style.color = color;
      detailTitle.textContent = r.fullTitle;
      detailTagline.textContent = r.tagline;

      detailLightBadge.textContent = timing.lightText;
      detailLightBadge.className = `badge badge--${timing.status}`;

      detailDistance.textContent = formatKm(r.distanceKm);
      detailElevation.textContent = `+${r.elevationGainM} m`;
      detailDuration.textContent = formatDuration(r.walkMinutesTotal);
      detailEta.textContent = `~${fromMin(timing.finishMin)}`;
      detailSummary.textContent = r.summary;

      detailWaypoints.replaceChildren();
      r.waypoints.forEach((wp) => {
        const li = document.createElement("li");
        const wpColor = wp.afterSanLuca ? color : (state.theme === "sun" ? "#B83E1A" : "#E07046");
        li.style.setProperty("--wp-color", wpColor);

        const timeMin = wp.afterSanLuca
          ? state.startMin + wp.walkMinFromStart + state.stopMin
          : state.startMin + wp.walkMinFromStart;

        const tSpan = document.createElement("span");
        tSpan.className = "wp-time mono";
        tSpan.textContent = fromMin(timeMin);

        const body = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = wp.name;
        const meta = document.createElement("span");
        meta.className = "wp-meta mono";
        meta.textContent = `${formatKm(wp.km)} · ${wp.eleM} m`;
        const desc = document.createElement("p");
        desc.className = "wp-desc";
        desc.textContent = wp.detail;
        body.append(title, meta, desc);

        const photo = getPhoto(wp.id);
        li.append(tSpan, body);

        if (photo) {
          const thumbBtn = document.createElement("button");
          thumbBtn.type = "button";
          thumbBtn.className = "wp-thumb";
          thumbBtn.setAttribute("aria-label", `Apri la foto: ${wp.name}`);
          thumbBtn.setAttribute("aria-haspopup", "dialog");

          const img = document.createElement("img");
          img.src = photo.src640;
          img.width = 64;
          img.height = 64;
          img.loading = "lazy";
          img.decoding = "async";
          img.alt = "";
          img.addEventListener("error", () => thumbBtn.remove());

          const iconWrap = document.createElement("span");
          iconWrap.className = "wp-thumb__icon";
          iconWrap.setAttribute("aria-hidden", "true");
          const svgNS = "http://www.w3.org/2000/svg";
          const svg = document.createElementNS(svgNS, "svg");
          svg.setAttribute("width", "12");
          svg.setAttribute("height", "12");
          svg.setAttribute("viewBox", "0 0 24 24");
          svg.setAttribute("fill", "none");
          svg.setAttribute("stroke", "currentColor");
          svg.setAttribute("stroke-width", "2.5");
          svg.setAttribute("stroke-linecap", "round");
          svg.setAttribute("stroke-linejoin", "round");
          const p1 = document.createElementNS(svgNS, "polyline");
          p1.setAttribute("points", "15 3 21 3 21 9");
          const p2 = document.createElementNS(svgNS, "polyline");
          p2.setAttribute("points", "9 21 3 21 3 15");
          const l1 = document.createElementNS(svgNS, "line");
          l1.setAttribute("x1", "21");
          l1.setAttribute("y1", "3");
          l1.setAttribute("x2", "14");
          l1.setAttribute("y2", "10");
          const l2 = document.createElementNS(svgNS, "line");
          l2.setAttribute("x1", "3");
          l2.setAttribute("y1", "21");
          l2.setAttribute("x2", "10");
          l2.setAttribute("y2", "14");
          svg.append(p1, p2, l1, l2);
          iconWrap.appendChild(svg);

          thumbBtn.append(img, iconWrap);
          thumbBtn.addEventListener("click", () => PhotoLightbox.open(wp.name, photo));
          li.appendChild(thumbBtn);
        }

        detailWaypoints.appendChild(li);
      });

      detailReturnTitle.textContent = r.returnDetails.title;
      detailReturnSummary.textContent = r.returnDetails.summary;
      if (r.returnDetails.transitUrl) {
        detailTransitLink.href = r.returnDetails.transitUrl;
        detailTransitLink.hidden = false;
      } else {
        detailTransitLink.hidden = true;
      }
      detailWarningText.textContent = r.warningNote;

      ctaFull.href = r.gmapsUrlFull;
      ctaSanLuca.href = r.gmapsUrlFromSanLuca;

      // Sticky mobile bar
      stickyDot.style.backgroundColor = color;
      stickyTitle.textContent = `Opz. ${r.code} · ${r.shortTitle}`;
      stickyEta.textContent = `Arrivo ~${fromMin(timing.finishMin)}`;
      stickyGmaps.href = r.gmapsUrlFull;

      LightWindowBar.update(r, timing);
      ElevationChart.render(r);
      renderSaturday(r, timing);
    }

    // refreshMap=false quando cambia solo l'orario: le tracce non cambiano, quindi non
    // ricostruiamo polilinee e marker a ogni tick dello slider (e non chiudiamo i popup aperti).
    function updateAll(fitMap, refreshMap) {
      renderTabsAndTable();
      renderDetail();
      if (refreshMap !== false) MapEngine.renderRoutes(fitMap);
    }

    function select(routeId) {
      if (state.routeId === routeId) return;
      const hadTabFocus = tabsContainer.contains(document.activeElement);
      state.routeId = routeId;
      updateAll(true);
      if (hadTabFocus) {
        const activeTab = tabsContainer.querySelector('[aria-selected="true"]');
        if (activeTab) activeTab.focus();
      }
    }

    // Keyboard navigation on tabs
    tabsContainer.addEventListener("keydown", function (e) {
      const idx = DATA.routes.findIndex((r) => r.id === state.routeId);
      if (e.key === "ArrowRight") {
        e.preventDefault();
        select(DATA.routes[(idx + 1) % DATA.routes.length].id);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        select(DATA.routes[(idx - 1 + DATA.routes.length) % DATA.routes.length].id);
      } else if (e.key === "Home") {
        e.preventDefault();
        select(DATA.routes[0].id);
      } else if (e.key === "End") {
        e.preventDefault();
        select(DATA.routes[DATA.routes.length - 1].id);
      }
    });

    renderSunday();
    return { select, updateAll };
  })();

  /* -------------------- 7. Simulator Controls -------------------- */
  (function initSimulator() {
    const slider = document.getElementById("start-time-slider");
    const display = document.getElementById("start-time-display");
    const minus15 = document.getElementById("btn-minus-15");
    const plus15 = document.getElementById("btn-plus-15");
    const nowBtn = document.getElementById("btn-now-time");
    const clampNotice = document.getElementById("now-clamp-notice");
    const presetBtns = document.querySelectorAll(".preset-btn");
    const stopBtns = document.querySelectorAll("[data-stop]");

    const simArr = document.getElementById("sim-sanluca-arr");
    const simDep = document.getElementById("sim-sanluca-dep");

    const minStart = toMin(CFG.minStartTime);
    const maxStart = toMin(CFG.maxStartTime);

    function syncSimulatorUI(fitMap) {
      const clamped = Math.max(minStart, Math.min(maxStart, state.startMin));
      state.startMin = clamped;
      slider.value = String(clamped);
      slider.setAttribute("aria-valuenow", String(clamped));
      const hhmm = fromMin(clamped);
      slider.setAttribute("aria-valuetext", "Partenza alle " + hhmm);
      display.textContent = hhmm;

      simArr.textContent = "~" + fromMin(clamped + CFG.sanLucaClimbMinutes);
      simDep.textContent = "~" + fromMin(clamped + CFG.sanLucaClimbMinutes + state.stopMin);

      presetBtns.forEach((b) => {
        b.classList.toggle("is-active", b.dataset.time === hhmm);
      });

      // Solo al primo avvio serve disegnare la mappa; poi l'orario non tocca le tracce
      RouteView.updateAll(fitMap, fitMap);
    }

    slider.addEventListener("input", () => {
      clampNotice.hidden = true;
      state.startMin = Number(slider.value);
      syncSimulatorUI(false);
    });

    minus15.addEventListener("click", () => {
      clampNotice.hidden = true;
      state.startMin -= 15;
      syncSimulatorUI(false);
    });

    plus15.addEventListener("click", () => {
      clampNotice.hidden = true;
      state.startMin += 15;
      syncSimulatorUI(false);
    });

    presetBtns.forEach((b) => {
      b.addEventListener("click", () => {
        clampNotice.hidden = true;
        state.startMin = toMin(b.dataset.time);
        syncSimulatorUI(false);
      });
    });

    nowBtn.addEventListener("click", () => {
      const now = new Date();
      const raw = Math.round((now.getHours() * 60 + now.getMinutes()) / 5) * 5;
      if (raw < minStart || raw > maxStart) {
        state.startMin = raw < minStart ? minStart : maxStart;
        clampNotice.textContent = `Fuori fascia ${CFG.minStartTime}–${CFG.maxStartTime}: impostato al limite`;
        clampNotice.hidden = false;
      } else {
        state.startMin = raw;
        clampNotice.hidden = true;
      }
      syncSimulatorUI(false);
    });

    stopBtns.forEach((b) => {
      b.addEventListener("click", () => {
        state.stopMin = Number(b.dataset.stop);
        stopBtns.forEach((x) => x.classList.toggle("is-active", x === b));
        syncSimulatorUI(false);
      });
    });

    syncSimulatorUI(true);
  })();

  /* -------------------- 9. Sticky Mobile Bar Observer -------------------- */
  (function initStickyBar() {
    const hero = document.querySelector(".hero");
    const stickyBar = document.getElementById("sticky-bar");
    if (!hero || !stickyBar || typeof IntersectionObserver === "undefined") return;

    const obs = new IntersectionObserver(
      (entries) => {
        stickyBar.hidden = entries[0].isIntersecting;
      },
      { threshold: 0.05 }
    );
    obs.observe(hero);
  })();

  /* -------------------- 10. Galleria Portico di San Luca -------------------- */
  (function renderPorticoGallery() {
    const container = document.getElementById("portico-gallery");
    if (!container) return;
    const section = container.closest("section");
    const photos = window.BONO_PHOTOS;
    const ids = photos && photos.galleries && photos.galleries.portico;
    if (!photos || !photos.items || !Array.isArray(ids) || ids.length === 0) {
      if (section) section.hidden = true;
      return;
    }

    function maybeHideSection() {
      if (container.children.length === 0 && section) {
        section.hidden = true;
      }
    }

    ids.forEach((id) => {
      const photo = photos.items[id];
      if (!photo) return;

      const figure = document.createElement("figure");
      figure.className = "photo-strip__item";

      const img = document.createElement("img");
      img.src = photo.src640;
      img.srcset = `${photo.src640} 640w, ${photo.src1280} 1280w`;
      img.sizes = "(min-width: 768px) 300px, 80vw";
      img.width = photo.width;
      img.height = photo.height;
      img.style.aspectRatio = `${photo.width} / ${photo.height}`;
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = photo.alt;
      img.addEventListener("error", () => {
        figure.remove();
        maybeHideSection();
      });

      const figcaption = document.createElement("figcaption");
      figcaption.className = "photo-strip__caption";
      const capText = document.createElement("span");
      capText.textContent = photo.caption;

      // Crediti nascosti nella galleria per scelta di Marco (2026-11-22): restano in photos.js
      figcaption.append(capText);
      figure.append(img, figcaption);
      container.appendChild(figure);
    });

    maybeHideSection();
  })();

  /* -------------------- Global Namespace -------------------- */
  window.BONO = {
    onThemeChange: function () {
      RouteView.updateAll(false);
      MapEngine.onThemeChange();
    }
  };
})();
