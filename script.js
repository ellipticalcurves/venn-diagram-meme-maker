
const canvas = document.getElementById("diagram");
const ctx = canvas.getContext("2d");

const waveControl = document.getElementById("waveCount");
const waveValue = document.getElementById("waveValue");

const combinationCount = document.getElementById("combinationCount");
const regionCount = document.getElementById("regionCount");

const hoverInfo = document.getElementById("hoverInfo");
const regionLegend = document.getElementById("regionLegend");

// --------------------------------------------------
// STATE
// --------------------------------------------------

let width = 0;
let height = 0;

let memberships;
let components;
let regions = [];

let hoveredRegion = -1;
let selectedRegion = -1;

const palette = [
    [239, 243, 248],
    [210, 229, 250],
    [207, 238, 224],
    [250, 230, 184],
    [229, 216, 247],
    [249, 215, 219],
    [211, 235, 241],
    [238, 226, 205]
];


// --------------------------------------------------
// MATHEMATICAL MODEL
// --------------------------------------------------

function smithWave(x, i) {
    const frequency = Math.pow(2, i);

    return Math.sin(frequency * x) / frequency;
}


// Convert a binary membership pattern into notation
function getExpression(mask, n) {

    const terms = [];

    for (let i = 0; i < n; i++) {

        const name = String.fromCharCode(65 + i);

        const inside = (mask & (1 << i)) !== 0;

        terms.push(inside ? name : `${name}ᶜ`);
    }

    return terms.join(" ∩ ");
}


// Human-readable description
function getDescription(mask, n) {

    const inside = [];
    const outside = [];

    for (let i = 0; i < n; i++) {

        const name = String.fromCharCode(65 + i);

        if (mask & (1 << i)) {
            inside.push(name);
        } else {
            outside.push(name);
        }
    }

    if (inside.length === 0) {
        return "Outside all sets";
    }

    if (outside.length === 0) {
        return "Inside all sets";
    }

    if (n === 2) {

        if (mask === 1) return "A only";
        if (mask === 2) return "B only";
        if (mask === 3) return "A and B";
        if (mask === 0) return "Neither A nor B";
    }

    return `Includes ${inside.join(", ")} · Excludes ${outside.join(", ")}`;
}


// --------------------------------------------------
// PIXEL MEMBERSHIP
// --------------------------------------------------

function calculateMemberships() {

    const n = Number(waveControl.value);

    memberships = new Uint8Array(width * height);

    for (let y = 0; y < height; y++) {

        for (let x = 0; x < width; x++) {

            const angle =
                (x / (width - 1)) * 2 * Math.PI - Math.PI;

            let mask = 0;

            for (let i = 0; i < n; i++) {

                const wave = smithWave(angle, i);

                const curveY =
                    height / 2 - wave * height * 0.38;

                if (y < curveY) {
                    mask |= (1 << i);
                }
            }

            memberships[y * width + x] = mask;
        }
    }
}


// --------------------------------------------------
// CONNECTED REGION DETECTION
// --------------------------------------------------

function calculateRegions() {

    const total = width * height;

    components = new Int32Array(total);
    components.fill(-1);

    const queue = new Int32Array(total);

    regions = [];

    for (let start = 0; start < total; start++) {

        if (components[start] !== -1) {
            continue;
        }

        const id = regions.length;
        const mask = memberships[start];

        let head = 0;
        let tail = 0;

        let sumX = 0;
        let sumY = 0;

        queue[tail++] = start;
        components[start] = id;

        while (head < tail) {

            const index = queue[head++];

            const x = index % width;
            const y = Math.floor(index / width);

            sumX += x;
            sumY += y;

            const neighbours = [
                index - 1,
                index + 1,
                index - width,
                index + width
            ];

            for (let j = 0; j < 4; j++) {

                const next = neighbours[j];

                if (next < 0 || next >= total) {
                    continue;
                }

                if (j === 0 && x === 0) continue;
                if (j === 1 && x === width - 1) continue;

                if (components[next] !== -1) {
                    continue;
                }

                if (memberships[next] !== mask) {
                    continue;
                }

                components[next] = id;
                queue[tail++] = next;
            }
        }

        // Find an actual pixel inside the region,
        // nearest to its geometric centroid.

        const centreX = sumX / tail;
        const centreY = sumY / tail;

        let bestIndex = queue[0];
        let bestDistance = Infinity;

        for (let i = 0; i < tail; i++) {

            const index = queue[i];

            const x = index % width;
            const y = Math.floor(index / width);

            const distance =
                Math.pow(x - centreX, 2) +
                Math.pow(y - centreY, 2);

            if (distance < bestDistance) {

                bestDistance = distance;
                bestIndex = index;
            }
        }

        regions.push({
            id,
            mask,
            size: tail,
            x: bestIndex % width,
            y: Math.floor(bestIndex / width),
            expression: getExpression(mask, Number(waveControl.value)),
            description: getDescription(mask, Number(waveControl.value))
        });
    }
}


// --------------------------------------------------
// COLOUR MANAGEMENT
// --------------------------------------------------

function getRegionColour(mask, highlighted) {

    const colour = palette[mask % palette.length];

    if (!highlighted) {
        return colour;
    }

    return colour.map(channel =>
        Math.round(channel + (255 - channel) * 0.24)
    );
}


// --------------------------------------------------
// CANVAS RENDERING
// --------------------------------------------------

function drawDiagram() {

    if (!width || !height || !memberships || !components) {
        return;
    }

    const image = ctx.createImageData(width, height);
    const pixels = image.data;

    const activeRegion =
        hoveredRegion !== -1 ? hoveredRegion : selectedRegion;

    // Draw region fills

    for (let i = 0; i < memberships.length; i++) {

        const regionId = components[i];

        const highlighted = regionId === activeRegion;

        const colour = getRegionColour(
            memberships[i],
            highlighted
        );

        const p = i * 4;

        pixels[p] = colour[0];
        pixels[p + 1] = colour[1];
        pixels[p + 2] = colour[2];
        pixels[p + 3] = 255;
    }

    ctx.putImageData(image, 0, 0);

    // Draw a subtle outline around the highlighted region

    if (activeRegion !== -1) {

        ctx.fillStyle = "rgba(40, 75, 115, 0.32)";

        for (let i = 0; i < components.length; i++) {

            if (components[i] !== activeRegion) {
                continue;
            }

            const x = i % width;
            const y = Math.floor(i / width);

            const neighbours = [
                i - 1,
                i + 1,
                i - width,
                i + width
            ];

            let boundary = false;

            for (let j = 0; j < 4; j++) {

                const next = neighbours[j];

                if (next < 0 || next >= components.length) {
                    boundary = true;
                    break;
                }

                if (j === 0 && x === 0) boundary = true;
                if (j === 1 && x === width - 1) boundary = true;

                if (components[next] !== activeRegion) {
                    boundary = true;
                }
            }

            if (boundary) {
                ctx.fillRect(x, y, 1, 1);
            }
        }
    }

    drawWaves();
    drawRegionLabels(activeRegion);
}


// --------------------------------------------------
// DRAW SINE WAVE BOUNDARIES
// --------------------------------------------------

function drawWaves() {

    const n = Number(waveControl.value);

    for (let i = 0; i < n; i++) {

        ctx.beginPath();

        for (let x = 0; x < width; x++) {

            const angle =
                (x / (width - 1)) * 2 * Math.PI - Math.PI;

            const wave = smithWave(angle, i);

            const y = height / 2 - wave * height * 0.38;

            if (x === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }

        ctx.strokeStyle = "#53677E";
        ctx.lineWidth = Math.max(1.5, width / 750);

        ctx.stroke();
    }
}


// --------------------------------------------------
// DRAW MATHEMATICAL REGION LABELS
// --------------------------------------------------

function drawRegionLabels(activeRegion) {

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const fontSize = Math.max(12 * dpr, 13);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const region of regions) {

        // Avoid placing text in extremely small components.
        if (region.size < 350) continue;

        const x = region.x;
        const y = region.y;

        const text = region.expression;

        ctx.font = `600 ${fontSize}px Arial`;

        const textWidth = ctx.measureText(text).width;

        const paddingX = 9 * dpr;
        const paddingY = 6 * dpr;

        const boxWidth = textWidth + paddingX * 2;
        const boxHeight = fontSize + paddingY * 2;

        const highlighted = region.id === activeRegion;

        ctx.fillStyle = highlighted
            ? "rgba(255,255,255,0.96)"
            : "rgba(255,255,255,0.82)";

        ctx.strokeStyle = highlighted
            ? "#4779AC"
            : "rgba(90,105,125,0.16)";

        ctx.lineWidth = dpr;

        ctx.beginPath();

        ctx.roundRect(
            x - boxWidth / 2,
            y - boxHeight / 2,
            boxWidth,
            boxHeight,
            5 * dpr
        );

        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#26384D";

        ctx.fillText(text, x, y);
    }
}


// --------------------------------------------------
// REGION INFORMATION PANEL
// --------------------------------------------------

function updateLegend() {

    regionLegend.innerHTML = "";

    regions.forEach(region => {

        const card = document.createElement("button");

        card.type = "button";
        card.className = "region-card";

        card.innerHTML = `
            <strong>${region.expression}</strong>
            <span>${region.description}</span>
            <small>Connected region ${region.id + 1}</small>
        `;

        card.addEventListener("click", () => {

            selectedRegion = region.id;

            updateLegend();
            updateHoverInfo(region);
            drawDiagram();
        });

        if (selectedRegion === region.id) {
            card.classList.add("active");
        }

        regionLegend.appendChild(card);
    });
}


function updateHoverInfo(region) {

    if (!region) {
        hoverInfo.textContent =
            "Select a region to explore it";
        return;
    }

    hoverInfo.textContent =
        `${region.expression} — ${region.description}`;
}


// --------------------------------------------------
// POINTER INTERACTION
// --------------------------------------------------

function handlePointerMove(event) {

    const rect = canvas.getBoundingClientRect();

    const x = Math.floor(
        (event.clientX - rect.left) * width / rect.width
    );

    const y = Math.floor(
        (event.clientY - rect.top) * height / rect.height
    );

    if (x < 0 || x >= width || y < 0 || y >= height) {
        return;
    }

    const index = y * width + x;

    const regionId = components[index];

    if (regionId === hoveredRegion) {
        return;
    }

    hoveredRegion = regionId;

    updateHoverInfo(regions[regionId]);
    updateLegend();
    drawDiagram();
}


function handlePointerLeave() {

    hoveredRegion = -1;

    updateHoverInfo(
        selectedRegion === -1
            ? null
            : regions[selectedRegion]
    );

    updateLegend();
    drawDiagram();
}


// --------------------------------------------------
// GENERATE DIAGRAM
// --------------------------------------------------

function generateDiagram() {

    if (!width || !height) return;

    const n = Number(waveControl.value);

    waveValue.textContent = n;

    combinationCount.textContent = Math.pow(2, n);

    hoveredRegion = -1;
    selectedRegion = -1;

    calculateMemberships();
    calculateRegions();

    regionCount.textContent = regions.length;

    updateLegend();
    updateHoverInfo(null);

    drawDiagram();
}


// --------------------------------------------------
// RESPONSIVE CANVAS
// --------------------------------------------------

function resizeCanvas() {

    const rect = canvas.getBoundingClientRect();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const newWidth = Math.max(1, Math.floor(rect.width * dpr));
    const newHeight = Math.max(1, Math.floor(rect.height * dpr));

    if (newWidth === width && newHeight === height) {
        return;
    }

    width = newWidth;
    height = newHeight;

    canvas.width = width;
    canvas.height = height;

    generateDiagram();
}


// --------------------------------------------------
// EVENTS
// --------------------------------------------------

waveControl.addEventListener("input", generateDiagram);

canvas.addEventListener("pointermove", handlePointerMove);
canvas.addEventListener("pointerleave", handlePointerLeave);

const resizeObserver = new ResizeObserver(resizeCanvas);

resizeObserver.observe(canvas);

resizeCanvas();
