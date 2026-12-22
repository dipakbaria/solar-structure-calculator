(() => {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const STORAGE_KEY = "solar_structure_app_v3";

  const DEFAULTS = {
    legDist: 120,
    legDistUnit: "in",
    legMode: "back", // "back", "front", or "angle"
    knownLegVal: 24,
    knownLegUnit: "in",
    frontLegVal: 49.51,
    frontLegUnit: "in",
    backLegVal: 24,
    backLegUnit: "in",
    tiltAngle: 12,
    numLegs: 4,
    totalPanels: 6,
    panelsPerRow: 3,
    numRows: 2,
    panelW: 45,
    panelL: 90,
    panelGap: 2,
    purlinExt: 2,
    rowGap: 18,
    purlinGap: 55.5,
    legSize: "40x60",
    legSlopeFace: "60",
    legCustomW: 40,
    legCustomD: 60,
    rafterSize: "40x60",
    rafterLen: 14,
    rafterLenUnit: "ft",
    rafterCustomText: "40 × 60 mm",
    numRafters: 2,
    stockLenFt: 20,
    purlinSize: "40x40",
    purlinCustomText: "40 × 40 mm",
    numPurlins: 4
  };

  let state = { ...DEFAULTS };
  let lastResult = null;

  const $ = id => document.getElementById(id);

  // Unit conversions -> inches
  function toInches(val, unit) {
    const n = parseFloat(val) || 0;
    if (unit === "ft") return n * 12;
    if (unit === "mm") return n / 25.4;
    return n;
  }
  function inToMm(inch) { return inch * 25.4; }
  function inToFt(inch) { return inch / 12; }
  function fmtIn(inch, d = 2) { return `${inch.toFixed(d)}"`; }
  function fmtFtIn(inch) {
    const ft = Math.floor(Math.max(0, inch) / 12);
    const rem = Math.max(0, inch) - ft * 12;
    return `${ft}' ${rem.toFixed(1)}"`;
  }
  function fmtDeg(deg) {
    const fixed = deg.toFixed(2);
    return fixed.endsWith(".00") ? `${deg.toFixed(0)}°` : `${fixed}°`;
  }

  function svgEl(tag, attrs = {}, parent = null) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  }
  function svgTxt(x, y, text, attrs = {}, parent = null) {
    const t = svgEl("text", Object.assign({ x, y, "font-family": "Segoe UI, system-ui, Arial, sans-serif" }, attrs), parent);
    t.textContent = text;
    return t;
  }
  function svgPill(parent, cx, cy, w, h, label, bg = "#ffffff", border = "#0f172a", tc = "#0f172a", fs = 10.5, rot = null) {
    const g = svgEl("g", rot ? { transform: `rotate(${rot} ${cx} ${cy})` } : {}, parent);
    svgEl("rect", { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 4, fill: bg, stroke: border, "stroke-width": "1" }, g);
    svgTxt(cx, cy + fs * 0.36, label, { fill: tc, "font-size": fs, "font-weight": "800", "text-anchor": "middle" }, g);
  }
  function addMarker(defs, id, color) {
    const m = svgEl("marker", { id, viewBox: "0 0 10 10", refX: "8.5", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" }, defs);
    svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: color }, m);
  }

  // Parse pipe size key into normalized display + numeric dimensions
  function getLegDimensions() {
    const key = state.legSize;
    if (key === "custom") {
      const w = Math.max(10, parseFloat(state.legCustomW) || 40);
      const d = Math.max(10, parseFloat(state.legCustomD) || 60);
      return { wMm: w, slopeMm: d, label: `${w} × ${d} mm` };
    }
    const [a, b] = key.split("x").map(Number);
    if (a === b) return { wMm: a, slopeMm: b, label: `${a} × ${b} mm` };
    const small = Math.min(a, b), big = Math.max(a, b);
    const useBig = parseInt(state.legSlopeFace, 10) === big;
    return {
      wMm: useBig ? small : big,
      slopeMm: useBig ? big : small,
      label: `${small} × ${big} mm`
    };
  }

  function getSizeLabel(key, customText) {
    if (key === "custom") return (customText || "Custom").trim();
    const [a, b] = key.split("x");
    return `${a} × ${b} mm`;
  }

  // Simple First-Fit-Decreasing stock pipe calculator (in inches)
  function packStock(cuts, stockIn) {
    const usable = stockIn;
    const sorted = [...cuts].filter(c => c > 0).sort((a, b) => b - a);
    const bins = [];
    const oversized = [];
    for (const c of sorted) {
      if (c > usable) {
        oversized.push(c);
        // Count as joined lengths needed
        const bars = Math.ceil(c / usable);
        bins.push(c - (bars - 1) * usable);
        for (let i = 1; i < bars; i++) bins.push(usable);
        continue;
      }
      let placed = false;
      for (let i = 0; i < bins.length; i++) {
        if (bins[i] + c + 0.125 <= usable) { // ~3mm saw kerf
          bins[i] += c + 0.125;
          placed = true;
          break;
        }
      }
      if (!placed) bins.push(c);
    }
    const totalCutIn = sorted.reduce((s, v) => s + v, 0);
    return { count: bins.length, totalCutIn, oversizedCount: oversized.length };
  }

  function updateLegFaceOptions() {
    const key = state.legSize;
    const isCustom = key === "custom";
    $("legCustomWWrap").style.display = isCustom ? "flex" : "none";
    $("legCustomDWrap").style.display = isCustom ? "flex" : "none";
    const sel = $("legSlopeFace");
    if (isCustom) {
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    const [a, b] = key.split("x").map(Number);
    if (a === b) {
      sel.innerHTML = `<option value="${a}">${a} mm (Square)</option>`;
      sel.value = String(a);
      state.legSlopeFace = String(a);
    } else {
      const small = Math.min(a, b), big = Math.max(a, b);
      sel.innerHTML = `<option value="${big}">${big} mm (Slope)</option><option value="${small}">${small} mm (Flat)</option>`;
      if (state.legSlopeFace !== String(big) && state.legSlopeFace !== String(small)) {
        state.legSlopeFace = String(big);
      }
      sel.value = state.legSlopeFace;
    }
  }

  function syncInputsFromState() {
    $("legDist").value = state.legDist;
    $("legDistUnit").value = state.legDistUnit;
    $("knownLegVal").value = state.knownLegVal;
    $("knownLegUnit").value = state.knownLegUnit;
    $("frontLegVal").value = state.frontLegVal;
    $("frontLegUnit").value = state.frontLegUnit;
    $("backLegVal").value = state.backLegVal;
    $("backLegUnit").value = state.backLegUnit;
    $("tiltAngle").value = state.tiltAngle;
    $("numLegs").value = state.numLegs;
    $("totalPanelsInput").value = state.totalPanels;
    $("panelsPerRow").value = state.panelsPerRow;
    $("numRows").value = state.numRows;
    $("panelW").value = state.panelW;
    $("panelL").value = state.panelL;
    $("panelGap").value = state.panelGap;
    $("purlinExt").value = state.purlinExt;
    $("rowGap").value = state.rowGap;
    $("purlinGap").value = state.purlinGap;
    $("legSize").value = state.legSize;
    $("legCustomW").value = state.legCustomW;
    $("legCustomD").value = state.legCustomD;
    $("rafterSize").value = state.rafterSize;
    $("rafterLen").value = state.rafterLen;
    $("rafterLenUnit").value = state.rafterLenUnit;
    $("rafterCustomText").value = state.rafterCustomText;
    $("numRafters").value = state.numRafters;
    $("stockLenFt").value = state.stockLenFt;
    $("purlinSize").value = state.purlinSize;
    $("purlinCustomText").value = state.purlinCustomText;
    $("numPurlins").value = state.numPurlins;

    updateLegFaceOptions();
    $("rafterCustomWrap").style.display = state.rafterSize === "custom" ? "flex" : "none";
    $("purlinCustomWrap").style.display = state.purlinSize === "custom" ? "flex" : "none";

    document.querySelectorAll(".seg-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === state.legMode));
    const isAngleMode = state.legMode === "angle";
    $("singleLegWrap").style.display = isAngleMode ? "none" : "flex";
    $("bothLegsWrap").style.display = isAngleMode ? "flex" : "none";
    $("knownLegLabel").textContent = state.legMode === "back" ? "Back Leg (Short) Height" : "Front Leg (Tall) Height";
    const tiltInput = $("tiltAngle");
    tiltInput.readOnly = isAngleMode;
    tiltInput.classList.toggle("calculated-input", isAngleMode);
    $("tiltAngleLabel").textContent = isAngleMode ? "Calculated Tilt Angle (°)" : "Tilt Angle (°)";
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = { ...DEFAULTS, ...parsed };
      }
    } catch (_) {}
  }

  function calculate() {
    const D = Math.max(0.1, toInches(state.legDist, state.legDistUnit));
    const isAngleMode = state.legMode === "angle";
    let backH, frontH, dH, angleDeg, rad, sinT, cosT, tanT, rawDiff = 0, frontShorterThanBack = false;

    if (isAngleMode) {
      frontH = Math.max(0, toInches(state.frontLegVal, state.frontLegUnit));
      backH = Math.max(0, toInches(state.backLegVal, state.backLegUnit));
      rawDiff = frontH - backH;
      frontShorterThanBack = rawDiff < 0;
      dH = Math.abs(rawDiff);
      rad = Math.atan2(dH, D);
      angleDeg = rad * 180 / Math.PI;
      sinT = Math.sin(rad);
      cosT = Math.cos(rad);
      tanT = Math.tan(rad);
      // Show live calculated angle in the readonly Tilt Angle field
      $("tiltAngle").value = angleDeg.toFixed(2);
    } else {
      const knownH = Math.max(0.1, toInches(state.knownLegVal, state.knownLegUnit));
      angleDeg = Math.min(60, Math.max(0, parseFloat(state.tiltAngle) || 0));
      rad = angleDeg * Math.PI / 180;
      sinT = Math.sin(rad);
      cosT = Math.cos(rad);
      tanT = Math.tan(rad);
      dH = D * tanT;
      if (state.legMode === "back") {
        backH = knownH;
        frontH = knownH + dH;
      } else {
        frontH = knownH;
        backH = knownH - dH;
      }
    }

    const legSlopeSpan = D / cosT;
    const numLegs = Math.max(2, parseInt(state.numLegs, 10) || 4);
    const frontLegQty = Math.ceil(numLegs / 2);
    const backLegQty = Math.floor(numLegs / 2);

    const panelsPerRow = Math.max(1, parseInt(state.panelsPerRow, 10) || 1);
    const numRows = Math.max(1, parseInt(state.numRows, 10) || 1);
    const gridSlots = panelsPerRow * numRows;
    const rawTotalPanels = Math.max(1, parseInt(state.totalPanels, 10) || gridSlots);
    const totalPanels = Math.min(rawTotalPanels, gridSlots);
    const emptySlots = Math.max(0, gridSlots - totalPanels);
    const panelW = Math.max(1, parseFloat(state.panelW) || 45);
    const panelL = Math.max(1, parseFloat(state.panelL) || 90);
    const panelGap = Math.max(0, parseFloat(state.panelGap) || 0);
    const purlinExt = Math.max(0, parseFloat(state.purlinExt) || 0);
    const rowGap = Math.max(0, parseFloat(state.rowGap) || 0);
    const purlinGap = Math.max(1, parseFloat(state.purlinGap) || 55.5);

    // Purlin Length Formula (user exact spec):
    // N * panelW + (N - 1) * panelGap + 2 * purlinExt
    const arrayWidth = panelsPerRow * panelW + (panelsPerRow - 1) * panelGap;
    const purlinLen = arrayWidth + 2 * purlinExt;
    const numPurlins = Math.max(2, parseInt(state.numPurlins, 10) || numRows * 2);

    // Rafter & Panel Slope Geometry
    const rafterLen = Math.max(12, toInches(state.rafterLen, state.rafterLenUnit));
    const numRafters = Math.max(2, parseInt(state.numRafters, 10) || 2);
    const totalPanelSlope = numRows * panelL + (numRows - 1) * rowGap;
    const panelEndOverhang = (panelL - purlinGap) / 2;

    // Purlin positions measured from lowest panel edge (s = 0)
    const purlinPositionsPanel = [];
    for (let r = 0; r < numRows; r++) {
      const rStart = r * (panelL + rowGap);
      purlinPositionsPanel.push(rStart + panelEndOverhang);
      purlinPositionsPanel.push(rStart + panelEndOverhang + purlinGap);
    }
    const pFirst = purlinPositionsPanel[0];
    const pLast = purlinPositionsPanel[purlinPositionsPanel.length - 1];
    const outerPurlinSpan = pLast - pFirst;

    // Center rafter symmetrically under the panel array
    const rafterStartS = (totalPanelSlope - rafterLen) / 2; // + means panel overhangs rafter bottom!
    const rafterOverhangPastPurlin = (rafterLen - outerPurlinSpan) / 2; // + means rafter extends past P1 & P4
    const purlinMarksFromRafter = purlinPositionsPanel.map(s => s - rafterStartS);

    // Leg pipe dimensions & miter cut offsets
    const legDim = getLegDimensions();
    const dropMm = legDim.slopeMm * tanT;
    const dropIn = dropMm / 25.4;
    const halfDropIn = dropIn / 2;

    const frontLong = frontH + halfDropIn;
    const frontShort = frontH - halfDropIn;
    const backLong = backH + halfDropIn;
    const backShort = backH - halfDropIn;

    const acuteDeg = 90 - angleDeg;
    const obtuseDeg = 90 + angleDeg;

    // Leg positions along panel slope (centered on rafter/array center)
    const centerS = totalPanelSlope / 2;
    const sBack = centerS - legSlopeSpan / 2;
    const sFront = centerS + legSlopeSpan / 2;

    const rafterLabel = getSizeLabel(state.rafterSize, state.rafterCustomText);
    const purlinLabel = getSizeLabel(state.purlinSize, state.purlinCustomText);
    const stockLenIn = Math.max(120, (parseFloat(state.stockLenFt) || 20) * 12);

    // Ground clearances at low panel edge & top panel edge
    const zAtS = s => backH + (s - sBack) * sinT;
    const lowPanelHeight = zAtS(0);
    const highPanelHeight = zAtS(totalPanelSlope);
    const horizFootprint = totalPanelSlope * cosT;
    const rafterHorizSpan = rafterLen * cosT;

    // Warnings / Checks
    const alerts = [];
    if (isAngleMode && frontShorterThanBack) {
      alerts.push({ type: "warn", msg: `Front Leg (${frontH.toFixed(2)}") is shorter than Back Leg (${backH.toFixed(2)}"). Showing slope magnitude ${fmtDeg(angleDeg)} (ΔH = ${dH.toFixed(2)}").` });
    }
    if (isAngleMode && dH < 0.01) {
      alerts.push({ type: "warn", msg: `Front Leg and Back Leg are equal (${frontH.toFixed(2)}") — structure is flat (0° tilt).` });
    }
    if (backH <= 0) {
      alerts.push({ type: "err", msg: `Back (Short) Leg height is ${backH.toFixed(2)}" (≤ 0). Increase Front Leg height or reduce Distance D (${D.toFixed(1)}").` });
    } else if (backH < 8) {
      alerts.push({ type: "warn", msg: `Back (Short) Leg is very low (${backH.toFixed(2)}"). Check low-edge panel clearance (${lowPanelHeight.toFixed(1)}").` });
    }
    if (lowPanelHeight < 4 && backH > 0) {
      alerts.push({ type: "warn", msg: `Bottom edge of solar panel is only ${lowPanelHeight.toFixed(1)}" above ground/roof (or below ground if negative)!` });
    }
    if (outerPurlinSpan > rafterLen) {
      alerts.push({ type: "err", msg: `Outer purlin span (P1–P${purlinPositionsPanel.length} = ${outerPurlinSpan.toFixed(1)}") is longer than Rafter (${rafterLen.toFixed(1)}"). Increase rafter length or reduce row gap (${rowGap}").` });
    }
    if (legSlopeSpan > rafterLen) {
      alerts.push({ type: "warn", msg: `Leg-to-leg slope span (${legSlopeSpan.toFixed(1)}") exceeds Rafter length (${rafterLen.toFixed(1)}"). Reduce Distance D (max recommended ≈ ${(rafterHorizSpan * 0.96).toFixed(1)}").` });
    }
    if (alerts.length === 0) {
      alerts.push({
        type: "ok",
        msg: isAngleMode
          ? `Calculated Tilt Angle = ${fmtDeg(angleDeg)} ✓ (from Front ${frontH.toFixed(2)}" − Back ${backH.toFixed(2)}" = ${dH.toFixed(2)}" over D = ${D.toFixed(1)}"). Both ${legDim.label} legs cut at ${fmtDeg(angleDeg)} miter.`
          : `Design valid ✓ — Rafter fits P1–P${purlinPositionsPanel.length} cleanly with ${rafterOverhangPastPurlin.toFixed(2)}" overhang on each end. Both ${legDim.label} legs cut at ${fmtDeg(angleDeg)} miter.`
      });
    }

    // Group stock pipe buying estimate by pipe size
    const stockBySize = new Map();
    const pushCut = (sizeLbl, lenIn, qty) => {
      if (!stockBySize.has(sizeLbl)) stockBySize.set(sizeLbl, []);
      for (let i = 0; i < qty; i++) stockBySize.get(sizeLbl).push(Math.max(0, lenIn));
    };
    pushCut(legDim.label, frontLong, frontLegQty);
    pushCut(legDim.label, backLong, backLegQty);
    pushCut(rafterLabel, rafterLen, numRafters);
    pushCut(purlinLabel, purlinLen, numPurlins);

    const stockSummary = [];
    stockBySize.forEach((cuts, sizeLbl) => {
      const packed = packStock(cuts, stockLenIn);
      stockSummary.push({ sizeLbl, ...packed, stockFt: stockLenIn / 12 });
    });

    lastResult = {
      isAngleMode, frontShorterThanBack,
      D, backH, frontH, dH, angleDeg, rad, sinT, cosT, tanT,
      legSlopeSpan, numLegs, frontLegQty, backLegQty,
      panelsPerRow, numRows, totalPanels, gridSlots, emptySlots, panelW, panelL, panelGap, purlinExt, rowGap, purlinGap,
      arrayWidth, purlinLen, numPurlins,
      rafterLen, numRafters, totalPanelSlope, panelEndOverhang,
      purlinPositionsPanel, outerPurlinSpan, rafterStartS, rafterOverhangPastPurlin, purlinMarksFromRafter,
      legDim, dropMm, dropIn, halfDropIn, frontLong, frontShort, backLong, backShort,
      acuteDeg, obtuseDeg, sBack, sFront, rafterLabel, purlinLabel, stockLenIn,
      lowPanelHeight, highPanelHeight, horizFootprint, rafterHorizSpan,
      alerts, stockSummary
    };

    renderUI(lastResult);
  }

  function renderUI(r) {
    $("legsBadge").textContent = `${r.numLegs} Legs (${r.frontLegQty} Front, ${r.backLegQty} Back)`;
    $("totalPanelsBadge").textContent = r.emptySlots > 0
      ? `${r.totalPanels} Panels (${r.panelsPerRow}×${r.numRows}, ${r.emptySlots} empty)`
      : `${r.totalPanels} Panels (${r.panelsPerRow}×${r.numRows})`;
    $("panelGridHint").textContent = r.emptySlots > 0
      ? `Grid: ${r.panelsPerRow} cols × ${r.numRows} rows = ${r.gridSlots} slots (${r.totalPanels} filled, ${r.emptySlots} empty). Purlin sized for ${r.panelsPerRow} cols.`
      : `Grid: ${r.panelsPerRow} cols × ${r.numRows} rows = ${r.totalPanels} panels (${r.numLegs} legs: ${r.frontLegQty} Front + ${r.backLegQty} Back).`;

    // Alerts
    const alertBox = $("alertBox");
    const worst = r.alerts.find(a => a.type === "err") || r.alerts.find(a => a.type === "warn") || r.alerts[0];
    alertBox.className = `alert-box show ${worst.type}`;
    alertBox.innerHTML = r.alerts.map(a => `<div>• ${a.msg}</div>`).join("");

    // KPI Cards
    $("kpiAngleLbl").textContent = r.isAngleMode ? "Calculated Tilt Angle ★" : "Tilt Angle (Slope)";
    $("kpiAngle").textContent = fmtDeg(r.angleDeg);
    $("kpiAngleSub").textContent = `Front ${fmtDeg(r.acuteDeg)} / Back ${fmtDeg(r.obtuseDeg)}`;
    $("kpiAngleExtra").textContent = `ΔH: ${fmtIn(r.dH)} • Drop: ${r.dropMm.toFixed(1)} mm`;

    $("kpiFront").textContent = fmtIn(r.frontH);
    $("kpiFrontSub").textContent = `${fmtFtIn(r.frontH)} • ${Math.round(inToMm(r.frontH))} mm`;
    $("kpiFrontCut").textContent = `Long: ${fmtIn(r.frontLong)} | Short: ${fmtIn(r.frontShort)}`;

    $("kpiBack").textContent = fmtIn(r.backH);
    $("kpiBackSub").textContent = `${fmtFtIn(r.backH)} • ${Math.round(inToMm(r.backH))} mm`;
    $("kpiBackCut").textContent = `Long: ${fmtIn(r.backLong)} | Short: ${fmtIn(r.backShort)}`;

    $("kpiPurlin").textContent = fmtIn(r.purlinLen, 1);
    $("kpiPurlinSub").textContent = `${fmtFtIn(r.purlinLen)} • ${Math.round(inToMm(r.purlinLen))} mm`;
    $("kpiPurlinExtra").textContent = `${r.numPurlins} Purlins × ${inToFt(r.purlinLen).toFixed(2)} ft = ${inToFt(r.purlinLen * r.numPurlins).toFixed(1)} ft`;

    $("kpiRafter").textContent = `${inToFt(r.rafterLen).toFixed(2)} ft`;
    $("kpiRafterSub").textContent = `${fmtIn(r.rafterLen, 1)} • ${Math.round(inToMm(r.rafterLen))} mm`;
    $("kpiRafterExtra").textContent = `P1–P${r.purlinPositionsPanel.length}: ${r.outerPurlinSpan.toFixed(1)}" | End: ${r.rafterOverhangPastPurlin.toFixed(2)}"`;

    // Cutting List Table
    $("cutListMeta").textContent = `ΔH = ${r.dH.toFixed(2)}" • ${fmtDeg(r.angleDeg)} Slope • ${r.totalPanels} Panels`;
    const rows = [
      {
        tag: "front", name: "Front Leg (Tall)", size: r.legDim.label, qty: r.frontLegQty,
        center: r.frontH, long: r.frontLong, short: r.frontShort,
        angle: `Top: ${fmtDeg(r.angleDeg)} (${fmtDeg(r.acuteDeg)}/${fmtDeg(r.obtuseDeg)}) • Drop ${r.dropMm.toFixed(1)} mm (${r.dropIn.toFixed(2)}")<br/>Bottom: 90° flat`
      },
      {
        tag: "back", name: "Back Leg (Short)", size: r.legDim.label, qty: r.backLegQty,
        center: r.backH, long: r.backLong, short: r.backShort,
        angle: `Top: ${fmtDeg(r.angleDeg)} (${fmtDeg(r.acuteDeg)}/${fmtDeg(r.obtuseDeg)}) • Drop ${r.dropMm.toFixed(1)} mm (${r.dropIn.toFixed(2)}")<br/>Bottom: 90° flat`
      },
      {
        tag: "raf", name: "Rafter", size: r.rafterLabel, qty: r.numRafters,
        center: r.rafterLen, long: null, short: null,
        angle: `Both ends: 90° straight (square) cut`
      },
      {
        tag: "pur", name: `Purlin (P1–P${r.numPurlins})`, size: r.purlinLabel, qty: r.numPurlins,
        center: r.purlinLen, long: null, short: null,
        angle: `Both ends: 90° straight • ${r.purlinExt}" extra each side`
      }
    ];

    $("cutTableBody").innerHTML = rows.map(row => `
      <tr>
        <td><span class="part-tag ${row.tag}">${row.name.split(" ")[0]}</span><strong>${row.name}</strong></td>
        <td>${row.size}</td>
        <td class="num"><strong>${row.qty}</strong></td>
        <td class="num"><strong>${row.center.toFixed(2)}"</strong></td>
        <td class="num">${fmtFtIn(row.center)}<br/><span style="color:#64748b;font-size:0.74rem;">${Math.round(inToMm(row.center))} mm</span></td>
        <td class="num">${row.long !== null ? `<strong>${row.long.toFixed(2)}"</strong> / ${row.short.toFixed(2)}"` : "— (Square)"}</td>
        <td class="num" style="text-align:left;font-size:0.76rem;">${row.angle}</td>
      </tr>
    `).join("");

    // Geometry Pills
    $("geometryPills").innerHTML = [
      `Leg Distance D: <strong>${r.D.toFixed(1)}" (${inToFt(r.D).toFixed(2)} ft)</strong>`,
      `Height Diff ΔH: <strong>${r.dH.toFixed(2)}"</strong>`,
      `Leg-to-Leg Slope Span: <strong>${r.legSlopeSpan.toFixed(2)}"</strong>`,
      `Total Panel Slope: <strong>${r.totalPanelSlope.toFixed(1)}" (${inToFt(r.totalPanelSlope).toFixed(2)} ft)</strong>`,
      `Horizontal Footprint: <strong>${r.horizFootprint.toFixed(1)}" (${inToFt(r.horizFootprint).toFixed(2)} ft)</strong>`,
      `Low Edge Height: <strong>${r.lowPanelHeight.toFixed(1)}"</strong>`,
      `High Edge Height: <strong>${r.highPanelHeight.toFixed(1)}"</strong>`,
      `Array Width: <strong>${r.arrayWidth.toFixed(1)}"</strong>`
    ].map(html => `<div class="d-pill">${html}</div>`).join("");

    // Stock Pipe Requirement Summary
    $("stockGrid").innerHTML = r.stockSummary.map(s => `
      <div class="stock-card">
        <div class="sc-title">GI Pipe: ${s.sizeLbl}</div>
        <div class="sc-val">${s.count} × ${s.stockFt} ft Pipes</div>
        <div class="sc-sub">Total Cut: ${inToFt(s.totalCutIn).toFixed(2)} ft (${(inToMm(s.totalCutIn) / 1000).toFixed(2)} m)${s.oversizedCount ? " • ⚠ Includes cut > stock (weld join)" : ""}</div>
      </div>
    `).join("");

    // Purlin Welding Marks Table
    $("purlinMarkBody").innerHTML = r.purlinMarksFromRafter.map((pos, idx) => {
      const prevGap = idx === 0 ? `${pos.toFixed(2)}" (from rafter end)` : `${(pos - r.purlinMarksFromRafter[idx - 1]).toFixed(2)}"`;
      const rowNum = Math.floor(idx / 2) + 1;
      const side = idx % 2 === 0 ? "Lower" : "Upper";
      return `
        <tr>
          <td><strong>P${idx + 1}</strong></td>
          <td class="num"><strong>${pos.toFixed(2)}"</strong></td>
          <td class="num">${fmtFtIn(pos)}</td>
          <td class="num">${Math.round(inToMm(pos))} mm</td>
          <td class="num">${prevGap}</td>
          <td>Row ${rowNum} — ${side} edge support</td>
        </tr>
      `;
    }).join("");

    // Draw all 4 live SVG diagrams
    drawSideSvg(r);
    drawPlanSvg(r);
    drawCutSvg(r);
    drawIsoSvg(r);
  }

  // ======================================================
  // 1. SIDE ELEVATION SVG
  // ======================================================
  function drawSideSvg(r) {
    const svg = $("svgSide");
    svg.innerHTML = "";
    const defs = svgEl("defs", {}, svg);
    addMarker(defs, "sdDark", "#0f172a");
    addMarker(defs, "sdBlue", "#1d4ed8");
    addMarker(defs, "sdRed", "#dc2626");
    addMarker(defs, "sdAmb", "#b45309");

    const maxS = Math.max(r.totalPanelSlope, r.rafterLen, r.sFront);
    const minS = Math.min(0, r.rafterStartS, r.sBack);
    const spanS = maxS - minS;
    const minZ = Math.min(0, r.lowPanelHeight - 5);
    const maxZ = Math.max(r.highPanelHeight + 35, r.frontH + 35, 95);

    const availW = 700, availH = 270;
    const sc = Math.min(availW / (spanS * r.cosT + 24), availH / (maxZ - minZ));
    const yG = 335;
    const x0 = 115 - minS * r.cosT * sc + (availW - spanS * r.cosT * sc) / 2;

    const xs = s => s * r.cosT;
    const zs = s => r.backH + (s - r.sBack) * r.sinT;
    const X = x => x0 + x * sc;
    const Y = z => yG - z * sc;
    const nx = -r.sinT, nz = r.cosT;

    // Ground line
    svgEl("line", { x1: 30, y1: yG, x2: 890, y2: yG, stroke: "#0f172a", "stroke-width": "2.4" }, svg);
    for (let gx = 36; gx < 886; gx += 18) {
      svgEl("line", { x1: gx, y1: yG, x2: gx - 8, y2: yG + 10, stroke: "#94a3b8", "stroke-width": "1.1" }, svg);
    }

    // Legs
    const drawLeg = (sPos, hVal, label, side) => {
      const cx = X(xs(sPos)), hw = 6.5;
      const yL = Y(zs(sPos) - 1.1), yR = Y(zs(sPos) + 1.1);
      svgEl("polygon", {
        points: `${cx - hw},${yG - 4} ${cx + hw},${yG - 4} ${cx + hw},${yR} ${cx - hw},${yL}`,
        fill: "#cbd5e1", stroke: "#0f172a", "stroke-width": "1.5"
      }, svg);
      svgEl("rect", { x: cx - 15, y: yG - 4, width: 30, height: 4, fill: "#475569", stroke: "#0f172a", "stroke-width": "1" }, svg);
      const lx = cx + (side === "l" ? -52 : 42);
      const yT = Y(zs(sPos));
      svgEl("line", { x1: cx + (side === "l" ? -hw - 2 : hw + 2), y1: yT, x2: lx + (side === "l" ? -6 : 6), y2: yT, stroke: "#64748b", "stroke-width": "0.9", "stroke-dasharray": "3 2" }, svg);
      svgEl("line", { x1: lx, y1: yG, x2: lx, y2: yT, stroke: "#0f172a", "stroke-width": "1.4", "marker-start": "url(#sdDark)", "marker-end": "url(#sdDark)" }, svg);
      const pillY = Math.min(yG - 17, (yG + yT) / 2 + (side === "l" ? 4 : 0));
      svgPill(svg, lx, pillY, 80, 29, "", "#fff", side === "l" ? "#475569" : "#1d4ed8");
      svgTxt(lx, pillY - 3, label, { fill: "#475569", "font-size": "9", "font-weight": "800", "text-anchor": "middle" }, svg);
      svgTxt(lx, pillY + 9, fmtIn(hVal), { fill: side === "l" ? "#0f172a" : "#1d4ed8", "font-size": "11", "font-weight": "800", "text-anchor": "middle" }, svg);
    };
    drawLeg(r.sBack, r.backH, "BACK", "l");
    drawLeg(r.sFront, r.frontH, "FRONT", "r");

    // 12° Angle Triangle
    const bx = X(xs(r.sBack)), by = Y(zs(r.sBack)), fx = X(xs(r.sFront)), fy = Y(zs(r.sFront));
    svgEl("line", { x1: bx, y1: by, x2: fx, y2: by, stroke: "#dc2626", "stroke-width": "1.3", "stroke-dasharray": "5 4" }, svg);
    svgEl("line", { x1: fx - 22, y1: by, x2: fx - 22, y2: fy, stroke: "#dc2626", "stroke-width": "1.5", "marker-start": "url(#sdRed)", "marker-end": "url(#sdRed)" }, svg);
    svgPill(svg, fx - 64, (by + fy) / 2, 74, 19, `ΔH ${r.dH.toFixed(1)}"`, "#fef2f2", "#dc2626", "#991b1b", 10);
    const arcR = 54;
    svgEl("path", { d: `M ${bx + arcR} ${by} A ${arcR} ${arcR} 0 0 0 ${bx + arcR * r.cosT} ${by - arcR * r.sinT}`, fill: "none", stroke: "#dc2626", "stroke-width": "1.8" }, svg);
    svgPill(svg, bx + 78, by + 13, 46, 18, fmtDeg(r.angleDeg), "#fef2f2", "#dc2626", "#b91c1c", 10);

    // Rafter (14 ft default!)
    const rS0 = r.rafterStartS, rS1 = r.rafterStartS + r.rafterLen;
    svgEl("line", { x1: X(xs(rS0)), y1: Y(zs(rS0)), x2: X(xs(rS1)), y2: Y(zs(rS1)), stroke: "#0f172a", "stroke-width": "9" }, svg);
    svgEl("line", { x1: X(xs(rS0)), y1: Y(zs(rS0)), x2: X(xs(rS1)), y2: Y(zs(rS1)), stroke: "#94a3b8", "stroke-width": "5" }, svg);

    // Purlins
    r.purlinPositionsPanel.forEach((ps, i) => {
      const px = X(xs(ps) + nx * 2.5), py = Y(zs(ps) + nz * 2.5);
      svgEl("rect", { x: px - 4.5, y: py - 3.5, width: 9, height: 7, fill: "#f59e0b", stroke: "#78350f", "stroke-width": "1.1", transform: `rotate(${-r.angleDeg} ${px} ${py})` }, svg);
      const dx = i === 0 ? -12 : (i === 2 ? -10 : (i === r.purlinPositionsPanel.length - 1 ? 10 : 0));
      const dy = i === 0 ? 15 : 22;
      svgTxt(px + dx, py + dy, `P${i + 1}`, { fill: "#92400e", "font-size": "9.5", "font-weight": "800", "text-anchor": "middle" }, svg);
    });

    // Panels (each row)
    for (let row = 0; row < r.numRows; row++) {
      const s0 = row * (r.panelL + r.rowGap), s1 = s0 + r.panelL;
      const xA = X(xs(s0) + nx * 4.7), yA = Y(zs(s0) + nz * 4.7);
      const xB = X(xs(s1) + nx * 4.7), yB = Y(zs(s1) + nz * 4.7);
      svgEl("line", { x1: xA, y1: yA, x2: xB, y2: yB, stroke: "#1d4ed8", "stroke-width": "6.5" }, svg);
      svgEl("line", { x1: xA, y1: yA, x2: xB, y2: yB, stroke: "#93c5fd", "stroke-width": "2" }, svg);
      const mx = (xA + xB) / 2 + nx * 13, my = (yA + yB) / 2 - nz * 13;
      svgTxt(mx, my, `Row ${row + 1} (${r.panelL}")`, { fill: "#1e3a8a", "font-size": "10", "font-weight": "800", "text-anchor": "middle", transform: `rotate(${-r.angleDeg} ${mx} ${my})` }, svg);
    }

    // Row Gap Label if >= 2 rows
    if (r.numRows >= 2 && r.rowGap > 0) {
      const gA = r.panelL, gB = r.panelL + r.rowGap;
      const mx = X(xs((gA + gB) / 2) + nx * 24), my = Y(zs((gA + gB) / 2) + nz * 24);
      svgPill(svg, mx, my, 56, 18, `${r.rowGap}" gap`, "#fffbeb", "#d97706", "#92400e", 9.5, -r.angleDeg);
    }

    // Rafter Length callout along slope above
    const ro = 48;
    const raX = X(xs(rS0) + nx * ro), raY = Y(zs(rS0) + nz * ro);
    const rbX = X(xs(rS1) + nx * ro), rbY = Y(zs(rS1) + nz * ro);
    svgEl("line", { x1: X(xs(rS0) + nx * 8), y1: Y(zs(rS0) + nz * 8), x2: raX + nx * 6, y2: raY - nz * 6, stroke: "#0f172a", "stroke-width": "0.8", "stroke-dasharray": "3 2" }, svg);
    svgEl("line", { x1: X(xs(rS1) + nx * 8), y1: Y(zs(rS1) + nz * 8), x2: rbX + nx * 6, y2: rbY - nz * 6, stroke: "#0f172a", "stroke-width": "0.8", "stroke-dasharray": "3 2" }, svg);
    svgEl("line", { x1: raX, y1: raY, x2: rbX, y2: rbY, stroke: "#0f172a", "stroke-width": "1.6", "marker-start": "url(#sdDark)", "marker-end": "url(#sdDark)" }, svg);
    svgPill(svg, (raX + rbX) / 2, (raY + rbY) / 2, 178, 20, `RAFTER = ${inToFt(r.rafterLen).toFixed(1)} ft (${r.rafterLen.toFixed(0)}")`, "#f8fafc", "#0f172a", "#0f172a", 10, -r.angleDeg);

    // Bottom Leg Distance D & Horizontal Footprint
    const yD1 = yG + 36, yD2 = yG + 68;
    svgEl("line", { x1: bx, y1: yG + 4, x2: bx, y2: yD1 + 6, stroke: "#1d4ed8", "stroke-width": "1", "stroke-dasharray": "3 2" }, svg);
    svgEl("line", { x1: fx, y1: yG + 4, x2: fx, y2: yD1 + 6, stroke: "#1d4ed8", "stroke-width": "1", "stroke-dasharray": "3 2" }, svg);
    svgEl("line", { x1: bx, y1: yD1, x2: fx, y2: yD1, stroke: "#1d4ed8", "stroke-width": "1.9", "marker-start": "url(#sdBlue)", "marker-end": "url(#sdBlue)" }, svg);
    svgPill(svg, (bx + fx) / 2, yD1, 205, 22, `LEG DISTANCE D = ${r.D.toFixed(1)}" (${inToFt(r.D).toFixed(2)} ft)`, "#eff6ff", "#1d4ed8", "#1e3a8a", 10.5);

    const xPL = X(xs(0)), xPR = X(xs(r.totalPanelSlope));
    svgEl("line", { x1: xPL, y1: yD2, x2: xPR, y2: yD2, stroke: "#475569", "stroke-width": "1.4", "marker-start": "url(#sdDark)", "marker-end": "url(#sdDark)" }, svg);
    svgPill(svg, (xPL + xPR) / 2, yD2, 232, 20, `TOTAL PANEL FOOTPRINT = ${r.horizFootprint.toFixed(1)}"`, "#fff", "#475569", "#0f172a", 10);
  }

  // ======================================================
  // 2. TOP / PLAN VIEW SVG (SHOWS EXACT PURLIN LENGTH!)
  // ======================================================
  function drawPlanSvg(r) {
    const svg = $("svgPlan");
    svg.innerHTML = "";
    const defs = svgEl("defs", {}, svg);
    addMarker(defs, "plDark", "#0f172a");
    addMarker(defs, "plBlue", "#1d4ed8");
    addMarker(defs, "plAmb", "#b45309");

    const sc = Math.min(720 / r.purlinLen, 250 / (r.totalPanelSlope * r.cosT));
    const x0 = (920 - r.purlinLen * sc) / 2;
    const y0 = 104;
    const X = w => x0 + (w + r.purlinExt) * sc;
    const Y = s => y0 + s * r.cosT * sc;

    // 4 Purlins extending past panels by r.purlinExt on each side!
    r.purlinPositionsPanel.forEach((ps, i) => {
      const py = Y(ps);
      svgEl("rect", { x: x0, y: py - 4, width: r.purlinLen * sc, height: 8, rx: 2, fill: "#f59e0b", stroke: "#78350f", "stroke-width": "1.1" }, svg);
      svgTxt(x0 - 10, py + 4, `P${i + 1}`, { fill: "#92400e", "font-size": "10.5", "font-weight": "800", "text-anchor": "end" }, svg);
    });

    // Rafters underneath
    const rafPositions = [];
    for (let i = 0; i < r.numRafters; i++) {
      const w = r.numRafters === 2
        ? (i === 0 ? r.arrayWidth * 0.22 : r.arrayWidth * 0.78)
        : (r.arrayWidth * (0.12 + 0.76 * (i / (r.numRafters - 1))));
      rafPositions.push(w);
      svgEl("line", { x1: X(w), y1: Y(r.rafterStartS), x2: X(w), y2: Y(r.rafterStartS + r.rafterLen), stroke: "#334155", "stroke-width": "5", "stroke-dasharray": "7 3", opacity: "0.75" }, svg);
    }

    // Legs (40×60 red squares)
    [r.sBack, r.sFront].forEach(s => {
      rafPositions.forEach(w => {
        svgEl("rect", { x: X(w) - 6, y: Y(s) - 8, width: 12, height: 16, fill: "#dc2626", stroke: "#0f172a", "stroke-width": "1.1" }, svg);
      });
    });

    // Panels (columns × rows, showing only actual totalPanels!)
    let drawnPanels = 0;
    for (let row = 0; row < r.numRows; row++) {
      const s0 = row * (r.panelL + r.rowGap), s1 = s0 + r.panelL;
      for (let col = 0; col < r.panelsPerRow; col++) {
        const w0 = col * (r.panelW + r.panelGap);
        const rx = X(w0), ry = Y(s0), rw = r.panelW * sc, rh = (s1 - s0) * r.cosT * sc;
        const isFilled = drawnPanels < r.totalPanels;
        drawnPanels++;
        if (isFilled) {
          svgEl("rect", { x: rx, y: ry, width: rw, height: rh, fill: "#eff6ff", stroke: "#1d4ed8", "stroke-width": "1.5", opacity: "0.82" }, svg);
          svgTxt(rx + rw / 2, ry + rh / 2 - 2, `R${row + 1}-C${col + 1}`, { fill: "#1e3a8a", "font-size": rw > 60 ? "10.5" : "8.5", "font-weight": "800", "text-anchor": "middle" }, svg);
          svgTxt(rx + rw / 2, ry + rh / 2 + 10, `${r.panelW}×${r.panelL}`, { fill: "#3b82f6", "font-size": rw > 60 ? "9" : "7.5", "font-weight": "700", "text-anchor": "middle" }, svg);
        } else {
          svgEl("rect", { x: rx, y: ry, width: rw, height: rh, fill: "#f8fafc", stroke: "#94a3b8", "stroke-width": "1.2", "stroke-dasharray": "5 4", opacity: "0.8" }, svg);
          svgTxt(rx + rw / 2, ry + rh / 2 + 3, "Empty", { fill: "#64748b", "font-size": "9.5", "font-weight": "700", "text-anchor": "middle" }, svg);
        }
      }
    }

    // Purlin Total Length dimension at TOP
    svgEl("line", { x1: x0, y1: 52, x2: x0 + r.purlinLen * sc, y2: 52, stroke: "#b45309", "stroke-width": "2", "marker-start": "url(#plAmb)", "marker-end": "url(#plAmb)" }, svg);
    svgEl("line", { x1: x0, y1: 52, x2: x0, y2: Y(r.purlinPositionsPanel[0]), stroke: "#d97706", "stroke-width": "0.9", "stroke-dasharray": "3 2" }, svg);
    svgEl("line", { x1: x0 + r.purlinLen * sc, y1: 52, x2: x0 + r.purlinLen * sc, y2: Y(r.purlinPositionsPanel[0]), stroke: "#d97706", "stroke-width": "0.9", "stroke-dasharray": "3 2" }, svg);
    svgPill(svg, 460, 52, 260, 24, `PURLIN LENGTH = ${r.purlinLen.toFixed(1)}" (${inToFt(r.purlinLen).toFixed(2)} ft)`, "#fffbeb", "#d97706", "#92400e", 11);

    // Array width dimension at bottom
    const yBot = Y(r.totalPanelSlope) + 34;
    svgEl("line", { x1: X(0), y1: yBot, x2: X(r.arrayWidth), y2: yBot, stroke: "#1d4ed8", "stroke-width": "1.6", "marker-start": "url(#plBlue)", "marker-end": "url(#plBlue)" }, svg);
    svgPill(svg, 460, yBot, 270, 22, `PANEL ARRAY = ${r.arrayWidth.toFixed(1)}" + ${r.purlinExt}" each end`, "#eff6ff", "#1d4ed8", "#1e3a8a", 10);

    // Gap indicator between first two panels
    if (r.panelsPerRow >= 2 && r.panelGap > 0) {
      const gx = X(r.panelW + r.panelGap / 2);
      svgPill(svg, gx, y0 - 16, 62, 18, `${r.panelGap}" gap`, "#fff", "#0f172a", "#0f172a", 9.5);
    }

    // End overhang badges
    svgTxt(x0 + (r.purlinExt * sc) / 2, y0 - 12, `${r.purlinExt}"`, { fill: "#b45309", "font-size": "9.5", "font-weight": "800", "text-anchor": "middle" }, svg);
    svgTxt(x0 + r.purlinLen * sc - (r.purlinExt * sc) / 2, y0 - 12, `${r.purlinExt}"`, { fill: "#b45309", "font-size": "9.5", "font-weight": "800", "text-anchor": "middle" }, svg);

    // Right side Leg Distance D
    const xR = x0 + r.purlinLen * sc + 38;
    svgEl("line", { x1: xR, y1: Y(r.sBack), x2: xR, y2: Y(r.sFront), stroke: "#dc2626", "stroke-width": "1.8", "marker-start": "url(#plDark)", "marker-end": "url(#plDark)" }, svg);
    svgPill(svg, xR, Y((r.sBack + r.sFront) / 2), 104, 20, `D = ${r.D.toFixed(1)}"`, "#fef2f2", "#dc2626", "#991b1b", 10, 90);

    svgTxt(460, 412, `${r.totalPanels} Panels (${r.panelsPerRow} × ${r.numRows}) • Amber = ${r.numPurlins} Purlins (${r.purlinLabel}) • Red = ${r.numLegs} Legs (${r.legDim.label})`, {
      fill: "#475569", "font-size": "11", "font-weight": "700", "text-anchor": "middle"
    }, svg);
  }

  // ======================================================
  // 3. LIVE LEG CUTTING DETAIL SVG
  // ======================================================
  function drawCutSvg(r) {
    const svg = $("svgCut");
    svg.innerHTML = "";
    const defs = svgEl("defs", {}, svg);
    addMarker(defs, "ctRed", "#dc2626");
    addMarker(defs, "ctDark", "#0f172a");

    const drawLegCut = (cx, title, centerH, longH, shortH, borderCol, fillCol) => {
      const w = 148;
      const drop = Math.min(72, Math.max(18, w * r.tanT * 1.4)); // readable slope
      const xL = cx - w / 2, xR = cx + w / 2;
      const yBot = 285, yTopL = 128, yTopR = yTopL - drop;

      svgEl("polygon", { points: `${xL},${yBot} ${xR},${yBot} ${xR},${yTopR} ${xL},${yTopL}`, fill: fillCol, stroke: "#0f172a", "stroke-width": "2" }, svg);
      svgEl("line", { x1: xL, y1: yTopL, x2: xR, y2: yTopR, stroke: "#dc2626", "stroke-width": "4.5" }, svg);
      svgEl("line", { x1: xL - 28, y1: yTopR, x2: xR + 22, y2: yTopR, stroke: "#dc2626", "stroke-width": "1.2", "stroke-dasharray": "5 3" }, svg);
      svgEl("line", { x1: xL, y1: yTopL, x2: xR, y2: yTopL, stroke: "#dc2626", "stroke-width": "1.1", "stroke-dasharray": "4 3" }, svg);

      // Drop arrow
      svgEl("line", { x1: xL - 18, y1: yTopR, x2: xL - 18, y2: yTopL, stroke: "#dc2626", "stroke-width": "1.8", "marker-start": "url(#ctRed)", "marker-end": "url(#ctRed)" }, svg);
      svgPill(svg, xL - 70, (yTopL + yTopR) / 2, 86, 30, "", "#fef2f2", "#dc2626");
      svgTxt(xL - 70, (yTopL + yTopR) / 2 - 3, `${r.dropMm.toFixed(1)} mm`, { fill: "#991b1b", "font-size": "10", "font-weight": "800", "text-anchor": "middle" }, svg);
      svgTxt(xL - 70, (yTopL + yTopR) / 2 + 9, `(${r.dropIn.toFixed(2)}")`, { fill: "#b91c1c", "font-size": "9", "font-weight": "700", "text-anchor": "middle" }, svg);

      // Angles
      svgPill(svg, xR + 30, yTopL - 2, 48, 20, fmtDeg(r.angleDeg), "#fef2f2", "#dc2626", "#b91c1c", 10.5);
      svgTxt(xL + 8, yTopL + 22, fmtDeg(r.obtuseDeg), { fill: "#0f172a", "font-size": "10.5", "font-weight": "900" }, svg);
      svgPill(svg, xR - 26, yTopL + 16, 44, 17, fmtDeg(r.acuteDeg), "#eff6ff", "#1d4ed8", "#1e3a8a", 9.5);

      // Bottom 90° flat base
      svgEl("line", { x1: xL - 20, y1: yBot, x2: xR + 20, y2: yBot, stroke: "#0f172a", "stroke-width": "2.6" }, svg);
      svgTxt(xL + 10, yBot - 8, "90°", { fill: "#0f172a", "font-size": "10.5", "font-weight": "800" }, svg);

      // Edge lengths
      svgTxt(xL + 8, 214, `Short:`, { fill: "#475569", "font-size": "10", "font-weight": "700" }, svg);
      svgTxt(xL + 8, 228, `${shortH.toFixed(2)}"`, { fill: "#0f172a", "font-size": "11.5", "font-weight": "900" }, svg);

      svgTxt(xR - 8, 214, `Long:`, { fill: "#1d4ed8", "font-size": "10", "font-weight": "700", "text-anchor": "end" }, svg);
      svgTxt(xR - 8, 228, `${longH.toFixed(2)}"`, { fill: "#1e3a8a", "font-size": "11.5", "font-weight": "900", "text-anchor": "end" }, svg);

      svgPill(svg, cx, 36, 220, 34, "", "#fff", borderCol);
      svgTxt(cx, 32, title, { fill: borderCol, "font-size": "11.5", "font-weight": "800", "text-anchor": "middle" }, svg);
      svgTxt(cx, 46, `Center: ${centerH.toFixed(2)}" (${fmtFtIn(centerH)})`, { fill: "#334155", "font-size": "10", "font-weight": "700", "text-anchor": "middle" }, svg);

      svgPill(svg, cx, yBot + 28, 128, 22, `Slope Side: ${r.legDim.slopeMm} mm`, "#f8fafc", "#475569", "#0f172a", 10);
    };

    drawLegCut(245, `BACK LEG (SHORT) × ${r.backLegQty}`, r.backH, r.backLong, r.backShort, "#475569", "#f1f5f9");
    drawLegCut(690, `FRONT LEG (TALL) × ${r.frontLegQty}`, r.frontH, r.frontLong, r.frontShort, "#1d4ed8", "#eff6ff");
    svgEl("line", { x1: 460, y1: 22, x2: 460, y2: 332, stroke: "#cbd5e1", "stroke-width": "1.2", "stroke-dasharray": "5 4" }, svg);
    svgTxt(460, 348, `Pipe: ${r.legDim.label} • Both cuts parallel: Front (Long) = ${fmtDeg(r.acuteDeg)}, Back (Short) = ${fmtDeg(r.obtuseDeg)}, Saw Setting = ${fmtDeg(r.angleDeg)}`, {
      fill: "#475569", "font-size": "11", "font-weight": "700", "text-anchor": "middle"
    }, svg);
  }

  // ======================================================
  // 4. LIVE 3D ISOMETRIC VIEW SVG
  // ======================================================
  function drawIsoSvg(r) {
    const svg = $("svgIso");
    svg.innerHTML = "";
    const defs = svgEl("defs", {}, svg);
    const pg = svgEl("linearGradient", { id: "isoPg", x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, defs);
    svgEl("stop", { offset: "0%", "stop-color": "#1e3a8a" }, pg);
    svgEl("stop", { offset: "100%", "stop-color": "#1d4ed8" }, pg);

    const W_tot = r.arrayWidth;
    const scale = Math.min(2.35, 430 / Math.max(W_tot, r.totalPanelSlope));
    const cosA = Math.cos(34 * Math.PI / 180), sinA = Math.sin(34 * Math.PI / 180);
    const cosE = Math.cos(18 * Math.PI / 180), sinE = Math.sin(18 * Math.PI / 180);
    const ox = (r.totalPanelSlope * r.cosT) / 2, oy = W_tot / 2, oz = Math.max(24, (r.backH + r.frontH) / 2);
    const cx = 465, cy = 200;

    const proj = (x, y, z) => {
      const dx = x - ox, dy = y - oy, dz = z - oz;
      const rx = dx * cosA - dy * sinA, ry = dx * sinA + dy * cosA;
      return [cx + rx * scale, cy - (dz * cosE - ry * sinE) * scale];
    };
    const pts = arr => arr.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const xAtS = s => s * r.cosT;
    const zAtS = s => r.backH + (s - r.sBack) * r.sinT;
    const nx = -r.sinT, nz = r.cosT;

    // Floor pad
    const pad = [[-15, -15, 0], [r.totalPanelSlope * r.cosT + 15, -15, 0], [r.totalPanelSlope * r.cosT + 15, W_tot + 15, 0], [-15, W_tot + 15, 0]].map(p => proj(...p));
    svgEl("polygon", { points: pts(pad), fill: "#f1f5f9", stroke: "#cbd5e1", "stroke-width": "1" }, svg);

    const drawBox = (x0, y0, z0, x1, y1, z1, top, sA, sB) => {
      const c = [proj(x0,y0,z0),proj(x1,y0,z0),proj(x1,y1,z0),proj(x0,y1,z0),proj(x0,y0,z1),proj(x1,y0,z1),proj(x1,y1,z1),proj(x0,y1,z1)];
      svgEl("polygon", { points: pts([c[0],c[1],c[5],c[4]]), fill: sA, stroke: "#334155", "stroke-width": "0.6" }, svg);
      svgEl("polygon", { points: pts([c[1],c[2],c[6],c[5]]), fill: sB, stroke: "#334155", "stroke-width": "0.6" }, svg);
      svgEl("polygon", { points: pts([c[4],c[5],c[6],c[7]]), fill: top, stroke: "#334155", "stroke-width": "0.6" }, svg);
    };
    const drawBeam = (p1, p2, hw, hh, cols) => {
      const u = Math.abs(p2[1] - p1[1]) > Math.abs(p2[0] - p1[0]) ? [hw * r.cosT, 0, hw * r.sinT] : [0, hw, 0];
      const v = [-hh * r.sinT, 0, hh * r.cosT];
      const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
      const c = [add(add(p1,u,-1),v,-1),add(add(p1,u,1),v,-1),add(add(p1,u,1),v,1),add(add(p1,u,-1),v,1),
                 add(add(p2,u,-1),v,-1),add(add(p2,u,1),v,-1),add(add(p2,u,1),v,1),add(add(p2,u,-1),v,1)].map(p => proj(...p));
      svgEl("polygon", { points: pts([c[0],c[1],c[5],c[4]]), fill: cols[2], stroke: "#334155", "stroke-width": "0.5" }, svg);
      svgEl("polygon", { points: pts([c[0],c[3],c[7],c[4]]), fill: cols[1], stroke: "#334155", "stroke-width": "0.5" }, svg);
      svgEl("polygon", { points: pts([c[1],c[2],c[6],c[5]]), fill: cols[1], stroke: "#334155", "stroke-width": "0.5" }, svg);
      svgEl("polygon", { points: pts([c[3],c[2],c[6],c[7]]), fill: cols[0], stroke: "#334155", "stroke-width": "0.5" }, svg);
    };

    const rafYs = [];
    for (let i = 0; i < r.numRafters; i++) {
      rafYs.push(r.numRafters === 2 ? (i === 0 ? W_tot * 0.22 : W_tot * 0.78) : (W_tot * (0.12 + 0.76 * (i / (r.numRafters - 1)))));
    }

    // Far legs & rafters first
    for (let i = rafYs.length - 1; i >= 0; i--) {
      const y = rafYs[i];
      [r.sBack, r.sFront].forEach(s => {
        const x = xAtS(s), h = Math.max(4, zAtS(s));
        drawBox(x - 5, y - 5, 0, x + 5, y + 5, 1.4, "#94a3b8", "#64748b", "#475569");
        drawBox(x - 2.3, y - 2.3, 1.4, x + 2.3, y + 2.3, h, "#cbd5e1", "#64748b", "#475569");
      });
      drawBeam([xAtS(r.rafterStartS), y, zAtS(r.rafterStartS)], [xAtS(r.rafterStartS + r.rafterLen), y, zAtS(r.rafterStartS + r.rafterLen)], 2, 2, ["#e2e8f0", "#94a3b8", "#475569"]);
    }

    // Purlins
    r.purlinPositionsPanel.forEach(ps => {
      const px = xAtS(ps) + nx * 3.2, pz = zAtS(ps) + nz * 3.2;
      drawBeam([px, -r.purlinExt, pz], [px, W_tot + r.purlinExt, pz], 1.6, 1.4, ["#fde68a", "#f59e0b", "#b45309"]);
    });

    // Panels (skip empty slots if totalPanels < rows × cols)
    for (let col = r.panelsPerRow - 1; col >= 0; col--) {
      const y0 = col * (r.panelW + r.panelGap), y1 = y0 + r.panelW;
      for (let row = 0; row < r.numRows; row++) {
        const slotIdx = row * r.panelsPerRow + col;
        if (slotIdx >= r.totalPanels) continue;
        const s0 = row * (r.panelL + r.rowGap), s1 = s0 + r.panelL;
        const pOff = 5.2;
        const cr = [
          [xAtS(s0) + nx * pOff, y0, zAtS(s0) + nz * pOff], [xAtS(s1) + nx * pOff, y0, zAtS(s1) + nz * pOff],
          [xAtS(s1) + nx * pOff, y1, zAtS(s1) + nz * pOff], [xAtS(s0) + nx * pOff, y1, zAtS(s0) + nz * pOff]
        ].map(p => proj(...p));
        const op = (col === 0 && row === 0) ? "0.72" : "0.94";
        svgEl("polygon", { points: pts(cr), fill: "url(#isoPg)", opacity: op, stroke: "#e2e8f0", "stroke-width": "1.6" }, svg);
      }
    }

    svgTxt(460, 405, `3D Preview: ${r.totalPanels} Panels • Back ${fmtIn(r.backH)} • Front ${fmtIn(r.frontH)} • Purlin ${r.purlinLen.toFixed(1)}" • Rafter ${inToFt(r.rafterLen).toFixed(1)} ft`, {
      fill: "#334155", "font-size": "11.5", "font-weight": "700", "text-anchor": "middle"
    }, svg);
  }

  // Export CSV Cutting Sheet
  function exportCsv() {
    if (!lastResult) return;
    const r = lastResult;
    const lines = [
      ["Part", "Pipe Size (mm)", "Qty", "Center/Cut Len (in)", "Cut Len (ft)", "Cut Len (mm)", "Long Tip (in)", "Short Tip (in)", "Cut Angle & Notes"],
      ["Front Leg (Tall)", r.legDim.label, r.frontLegQty, r.frontH.toFixed(2), inToFt(r.frontH).toFixed(2), Math.round(inToMm(r.frontH)), r.frontLong.toFixed(2), r.frontShort.toFixed(2), `Top ${fmtDeg(r.angleDeg)} (${fmtDeg(r.acuteDeg)}/${fmtDeg(r.obtuseDeg)}) Drop ${r.dropMm.toFixed(1)}mm | Base 90 deg`],
      ["Back Leg (Short)", r.legDim.label, r.backLegQty, r.backH.toFixed(2), inToFt(r.backH).toFixed(2), Math.round(inToMm(r.backH)), r.backLong.toFixed(2), r.backShort.toFixed(2), `Top ${fmtDeg(r.angleDeg)} (${fmtDeg(r.acuteDeg)}/${fmtDeg(r.obtuseDeg)}) Drop ${r.dropMm.toFixed(1)}mm | Base 90 deg`],
      ["Rafter", r.rafterLabel, r.numRafters, r.rafterLen.toFixed(2), inToFt(r.rafterLen).toFixed(2), Math.round(inToMm(r.rafterLen)), "", "", "90 deg square both ends"],
      [`Purlin (P1-P${r.numPurlins})`, r.purlinLabel, r.numPurlins, r.purlinLen.toFixed(2), inToFt(r.purlinLen).toFixed(2), Math.round(inToMm(r.purlinLen)), "", "", `90 deg square | ${r.panelsPerRow}x${r.panelW}" + ${r.panelGap}" gap + ${r.purlinExt}" each end`]
    ];
    const csv = lines.map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const filename = `solar-structure-cutlist-${r.panelsPerRow}x${r.numRows}.csv`;
    if (window.AndroidBridge && typeof window.AndroidBridge.shareCsv === "function") {
      window.AndroidBridge.shareCsv(filename, csv);
      return;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Event Binding
  function bindEvents() {
    const readIds = [
      "legDist", "legDistUnit", "knownLegVal", "knownLegUnit", "frontLegVal", "frontLegUnit", "backLegVal", "backLegUnit", "tiltAngle", "numLegs",
      "totalPanelsInput", "panelsPerRow", "numRows", "panelW", "panelL", "panelGap", "purlinExt", "rowGap", "purlinGap",
      "legSize", "legSlopeFace", "legCustomW", "legCustomD",
      "rafterSize", "rafterLen", "rafterLenUnit", "rafterCustomText", "numRafters", "stockLenFt",
      "purlinSize", "purlinCustomText", "numPurlins"
    ];

    readIds.forEach(id => {
      $(id).addEventListener("input", () => {
        if (id === "totalPanelsInput") {
          const tp = Math.max(1, parseInt($(id).value, 10) || 1);
          const rows = Math.max(1, parseInt(state.numRows, 10) || 2);
          state.totalPanels = tp;
          state.panelsPerRow = Math.ceil(tp / rows);
          $("panelsPerRow").value = state.panelsPerRow;
        } else {
          state[id] = $(id).value;
        }

        if (id === "panelsPerRow" || id === "numRows") {
          const cols = Math.max(1, parseInt(state.panelsPerRow, 10) || 1);
          const rows = Math.max(1, parseInt(state.numRows, 10) || 1);
          state.totalPanels = cols * rows;
          $("totalPanelsInput").value = state.totalPanels;
        }
        if (id === "numRows") {
          const rows = Math.max(1, parseInt(state.numRows, 10) || 2);
          state.numPurlins = rows * 2;
          $("numPurlins").value = state.numPurlins;
        }
        if (id === "numLegs") {
          const nl = Math.max(2, parseInt(state.numLegs, 10) || 4);
          state.numRafters = Math.max(2, Math.ceil(nl / 2));
          $("numRafters").value = state.numRafters;
        }
        if (id === "legSize") updateLegFaceOptions();
        if (id === "rafterSize") $("rafterCustomWrap").style.display = state.rafterSize === "custom" ? "flex" : "none";
        if (id === "purlinSize") $("purlinCustomWrap").style.display = state.purlinSize === "custom" ? "flex" : "none";
        saveState();
        calculate();
      });
    });

    // Calculation mode toggle (Back -> Front, Front -> Back, Both -> Angle)
    const fromInches = (valIn, unit) => {
      if (unit === "ft") return +(valIn / 12).toFixed(2);
      if (unit === "mm") return Math.round(valIn * 25.4);
      return +valIn.toFixed(2);
    };
    document.querySelectorAll(".seg-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const newMode = btn.dataset.mode;
        if (newMode !== state.legMode && lastResult) {
          // Keep current physical geometry seamlessly when switching modes!
          state.tiltAngle = +lastResult.angleDeg.toFixed(2);
          if (newMode === "angle") {
            state.frontLegVal = fromInches(lastResult.frontH, state.frontLegUnit);
            state.backLegVal = fromInches(lastResult.backH, state.backLegUnit);
          } else {
            const curValIn = newMode === "back" ? lastResult.backH : lastResult.frontH;
            state.knownLegVal = fromInches(curValIn, state.knownLegUnit);
          }
        }
        state.legMode = newMode;
        syncInputsFromState();
        saveState();
        calculate();
      });
    });

    // Diagram tabs
    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === t));
        document.querySelectorAll(".diagram-pane").forEach(p => p.classList.toggle("active", p.dataset.pane === t));
      });
    });

    $("btnCsv").addEventListener("click", exportCsv);
    $("btnPrint").addEventListener("click", () => {
      if (window.AndroidBridge && typeof window.AndroidBridge.printPage === "function") {
        window.AndroidBridge.printPage();
      } else {
        window.print();
      }
    });
    $("btnReset").addEventListener("click", () => {
      state = { ...DEFAULTS };
      syncInputsFromState();
      saveState();
      calculate();
    });
  }

  // Initialize
  loadState();
  syncInputsFromState();
  bindEvents();
  calculate();
})();
