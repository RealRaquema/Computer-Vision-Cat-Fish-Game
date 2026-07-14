// ----------------------------------------------------
// Fish Thief 3D: WebGL Cat Runner Gameplay Engine
// ----------------------------------------------------

let scene, camera, renderer;
let startScreen, gameOverScreen, scoreText, finalScoreText, startButton, restartButton;
let introMusic, chaseMusic, caughtMusic;

// Gameplay constants
const SPEED_BASE = 0.65;
const SPEED_MAX = 1.35;
const LANE_X_POSITIONS = [-2.2, 0.0, 2.2];

// Game State Variables
let speed = SPEED_BASE;
let score = 0;
let gameOver = false;
let gameActive = false;
let inIntro = false;
let introTimer = 0;
let introShop = null;
let shopFishMesh = null;
let targetLane = 1; // Center Lane (0 = Left, 1 = Center, 2 = Right)
let lastTime = 0;
let fpsTimer = 0;
let fpsCount = 0;

// Entities
let playerCat;
let fishmonger;
let playerCollider = new THREE.Box3();
let mongerCollider = new THREE.Box3();
let roadSegments = [];
let obstacles = [];
let collectibles = [];
let sceneryItems = [];
let splashParticles = [];

// Telemetry/Timers
let obstacleTimer = 0;
let collectibleTimer = 0;
let sceneryTimer = 0;
let chaseZ = 6.0; // Current Z distance behind the cat
let catchAnimTimer = 0;
let grassTexture, brickTexture, cobbleTexture;

// Jump Physics State
let isJumping = false;
let jumpVelocity = 0.0;
const JUMP_GRAVITY = -0.016; // Gravity force per frame
const JUMP_FORCE = 0.32; // Jump upward lift velocity
const catBaseY = 0.05;

// UI DOM setup
document.addEventListener("DOMContentLoaded", () => {
    startButton = document.getElementById("start-btn");
    restartButton = document.getElementById("restart-btn");
    startScreen = document.getElementById("start-screen");
    gameOverScreen = document.getElementById("game-over-screen");
    scoreText = document.getElementById("score_text");
    finalScoreText = document.getElementById("final-score");

    startButton.addEventListener("click", () => {
        startGame();
    });
    
    restartButton.addEventListener("click", startGame);

    // Keyboard controls
    window.addEventListener("keydown", (e) => {
        if (!gameActive) {
            if (e.code === "Space" && gameOver) startGame();
            return;
        }

        if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
            steerLeft();
        } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
            steerRight();
        } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W" || e.code === "Space") {
            triggerJump();
        }
    });

    // Initialize audio elements
    introMusic = new Audio('intro.mp3');
    introMusic.loop = true;
    
    chaseMusic = new Audio('chase.mpeg');
    chaseMusic.loop = true;
    
    caughtMusic = new Audio('caught.mpeg');
    caughtMusic.loop = false;

    init3D();
    window.addEventListener("resize", onWindowResize);
});

// Jump triggering
function triggerJump() {
    if (!gameActive || gameOver || isJumping) return;
    isJumping = true;
    jumpVelocity = JUMP_FORCE;
    logConsole("Cat leaps upward! Meeeow!", "info");
}
window.triggerCatJump = triggerJump;

// Steering functions
function steerLeft() {
    if (targetLane > 0) targetLane--;
}

function steerRight() {
    if (targetLane < 2) targetLane++;
}

window.steerToLane = function(laneIndex) {
    if (gameActive && !gameOver) {
        targetLane = laneIndex;
    }
};

// Global logger
function logConsole(message, type = "info") {
    const consoleLogs = document.getElementById("console-logs");
    if (!consoleLogs) return;
    
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];
    const entry = document.createElement("div");
    entry.className = "log-entry";
    if (type === "warn") entry.classList.add("log-warn");
    if (type === "err") entry.classList.add("log-err");
    
    entry.textContent = `[${timeStr}] ${message}`;
    consoleLogs.appendChild(entry);
    consoleLogs.scrollTop = consoleLogs.scrollHeight;
}

// Window resize handler to maintain aspect ratio on rotate / resize
function onWindowResize() {
    const container = document.getElementById("canvas-container");
    if (!container || !renderer || !camera) return;
    const width = container.clientWidth;
    const height = container.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
}

// Memory Cleanup: recursive disposal of geometries and materials to avoid leaks
function disposeHierarchy(obj) {
    if (!obj) return;
    obj.traverse(child => {
        if (child.isMesh) {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) {
                    child.material.forEach(m => {
                        if (typeof m.dispose === 'function') m.dispose();
                    });
                } else {
                    if (typeof child.material.dispose === 'function') child.material.dispose();
                }
            }
        }
    });
}

// Remove from scene and clear resources
function removeAndDispose(obj) {
    if (!obj) return;
    disposeHierarchy(obj);
    scene.remove(obj);
}

// ----------------------------------------------------
// Setup Three.js 3D World
// ----------------------------------------------------
function init3D() {
    const container = document.getElementById("canvas-container");
    const width = container.clientWidth;
    const height = container.clientHeight;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xfef3c7); // Match light pastel background

    camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    // Position camera behind and elevated, looking down the street
    camera.position.set(0, 3.2, 5.0);
    camera.lookAt(new THREE.Vector3(0, 0.6, -6));

    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;
    
    // Disable antialiasing on mobile to increase frame rate
    renderer = new THREE.WebGLRenderer({ antialias: !isMobile });
    renderer.setSize(width, height);
    // Disable shadow maps on mobile to save GPU cycles
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Lights
    const ambientLight = new THREE.AmbientLight(0xfffbeb, 0.7);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffedd5, 0.9); // Warm solar light
    dirLight.position.set(15, 30, 15);
    dirLight.castShadow = !isMobile;
    dirLight.shadow.mapSize.width = isMobile ? 512 : 1024; // Low res shadows on mobile if enabled
    dirLight.shadow.mapSize.height = isMobile ? 512 : 1024;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 100;
    scene.add(dirLight);

    // Textures initialization
    grassTexture = createGrassTexture();
    brickTexture = createBrickTexture();
    cobbleTexture = createCobbleTexture();

    // Scene Environment setup
    createEnvironmentSky();
    createCobbleStreet();

    // Start rendering frame loop
    requestAnimationFrame(gameLoop);
    logConsole("Fish Thief 3D Scene setup ready.");
}

function createEnvironmentSky() {
    // Backdrop horizon plane (clear blue sky)
    const skyGeo = new THREE.PlaneGeometry(200, 60);
    const skyMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, side: THREE.DoubleSide }); // bright sky-blue
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.position.set(0, 6, -90);
    scene.add(sky);

    // Glowing sun
    const sunGeo = new THREE.SphereGeometry(7, 16, 16);
    const sun = new THREE.Mesh(sunGeo, new THREE.MeshBasicMaterial({ color: 0xffedd5 }));
    sun.position.set(22, 14, -88);
    scene.add(sun);

    // Warm corona glow
    const corona = new THREE.Mesh(
        new THREE.RingGeometry(7.2, 14, 16),
        new THREE.MeshBasicMaterial({ color: 0xfffad2, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    corona.position.set(22, 14, -88.1);
    scene.add(corona);

    // Procedural far away mountains/city line
    const mountainMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, side: THREE.DoubleSide });
    const mountainGeo = new THREE.BufferGeometry();
    const vertices = [];
    const segments = 12;
    const startX = -100;
    const width = 200;
    
    for (let i = 0; i <= segments; i++) {
        const x = startX + (i * (width / segments));
        const y = 3 + (Math.sin(i * 1.5) * 3) + (Math.cos(i * 0.7) * 1.5);
        if (i > 0) {
            const px = startX + ((i - 1) * (width / segments));
            const py = 3 + (Math.sin((i - 1) * 1.5) * 3) + (Math.cos((i - 1) * 0.7) * 1.5);
            vertices.push(px, py, 0, x, y, 0, px, 0, 0);
            vertices.push(px, 0, 0, x, y, 0, x, 0, 0);
        }
    }
    mountainGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    const mountains = new THREE.Mesh(mountainGeo, mountainMat);
    mountains.position.set(0, -1.0, -85);
    scene.add(mountains);
}

// ----------------------------------------------------
// Infinite Road & Texture Generators
// ----------------------------------------------------
const ROAD_SEGMENT_LENGTH = 60;
function createCobbleStreet() {
    for (let i = 0; i < 3; i++) {
        const segment = new THREE.Group();
        segment.position.z = -i * ROAD_SEGMENT_LENGTH;

        // Sidewalk Grass
        const grassGeo = new THREE.PlaneGeometry(160, ROAD_SEGMENT_LENGTH);
        const grassMat = new THREE.MeshStandardMaterial({ map: grassTexture, roughness: 0.95 });
        const grass = new THREE.Mesh(grassGeo, grassMat);
        grass.rotation.x = -Math.PI / 2;
        grass.position.y = -0.06;
        grass.receiveShadow = true;
        segment.add(grass);

        // Cobblestone Main road surface
        const roadGeo = new THREE.BoxGeometry(6.4, 0.1, ROAD_SEGMENT_LENGTH);
        const roadMat = new THREE.MeshStandardMaterial({ map: cobbleTexture, roughness: 0.8 });
        const road = new THREE.Mesh(roadGeo, roadMat);
        road.receiveShadow = true;
        segment.add(road);

        // Dashed lane dividers to show lanes clearly
        const dashLength = 2.0;
        const dashGap = 2.0;
        const dashGeo = new THREE.PlaneGeometry(0.08, dashLength);
        const dashMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
        
        for (let z = -ROAD_SEGMENT_LENGTH / 2; z < ROAD_SEGMENT_LENGTH / 2; z += dashLength + dashGap) {
            const dash1 = new THREE.Mesh(dashGeo, dashMat);
            dash1.rotation.x = -Math.PI / 2;
            dash1.position.set(-1.1, 0.052, z); // slightly elevated to avoid z-fighting
            segment.add(dash1);

            const dash2 = dash1.clone();
            dash2.position.x = 1.1;
            segment.add(dash2);
        }

        // Cobblestone road shoulder curbs (stone borders)
        const curbGeo = new THREE.BoxGeometry(0.15, 0.22, ROAD_SEGMENT_LENGTH);
        const curbMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.8 });
        
        const curbL = new THREE.Mesh(curbGeo, curbMat);
        curbL.position.set(-3.2, 0.06, 0);
        curbL.castShadow = true;
        segment.add(curbL);
        
        const curbR = curbL.clone();
        curbR.position.x = 3.2;
        segment.add(curbR);

        scene.add(segment);
        roadSegments.push(segment);
    }
}

function createGrassTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#86efac"; // Pastel green
    ctx.fillRect(0, 0, 256, 256);
    
    // Draw blades
    for (let i = 0; i < 4000; i++) {
        const x = Math.random() * 256;
        const y = Math.random() * 256;
        const len = 3 + Math.random() * 6;
        const green = 180 + Math.floor(Math.random() * 60);
        ctx.strokeStyle = `rgb(22, ${green}, 90)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (Math.random() * 1.5 - 0.75), y - len);
        ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(16, 8);
    return texture;
}

function createBrickTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 512;
    const ctx = canvas.getContext("2d");
    
    // Base warm brick orange
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(0, 0, 256, 512);
    
    // Draw brick mortar lines
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 1.5;
    const rows = 32;
    const blockH = 512 / rows;
    for (let r = 0; r < rows; r++) {
        const y = r * blockH;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
        const cols = 6;
        const blockW = 256 / cols;
        const offset = (r % 2) * (blockW / 2);
        for (let c = -1; c <= cols; c++) {
            const x = c * blockW + offset;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + blockH); ctx.stroke();
        }
    }
    
    // Draw glowing yellow windows with dark brown frames directly onto the canvas
    ctx.fillStyle = "#fef08a"; // Glowing yellow light
    ctx.strokeStyle = "#7c2d12"; // Dark frame border
    ctx.lineWidth = 3;
    
    const winRows = 6;
    const winCols = 3;
    const winW = 36;
    const winH = 48;
    
    for (let r = 0; r < winRows; r++) {
        for (let c = 0; c < winCols; c++) {
            const wx = 24 + c * 80;
            const wy = 40 + r * 80;
            
            // Draw window glass pane
            ctx.fillRect(wx, wy, winW, winH);
            ctx.strokeRect(wx, wy, winW, winH);
            
            // Draw window cross bars
            ctx.strokeStyle = "#7c2d12";
            ctx.lineWidth = 2;
            
            // vertical division
            ctx.beginPath();
            ctx.moveTo(wx + winW / 2, wy);
            ctx.lineTo(wx + winW / 2, wy + winH);
            ctx.stroke();
            
            // horizontal division
            ctx.beginPath();
            ctx.moveTo(wx, wy + winH / 2);
            ctx.lineTo(wx + winW, wy + winH / 2);
            ctx.stroke();
        }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 1); // Fit exactly on building walls
    return texture;
}

function createCobbleTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#94a3b8"; // slate grey cobble
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.5;
    const rows = 16;
    const cols = 8;
    const blockW = 256 / cols;
    const blockH = 256 / rows;
    for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (blockW / 2);
        for (let c = -1; c <= cols; c++) {
            const x = c * blockW + offset;
            const y = r * blockH;
            ctx.fillStyle = r % 2 === 0 ? "#7b8794" : "#a6b1bf";
            ctx.fillRect(x + 1.5, y + 1.5, blockW - 3, blockH - 3);
            ctx.strokeRect(x + 1.5, y + 1.5, blockW - 3, blockH - 3);
        }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 10);
    return texture;
}

// ----------------------------------------------------
// Entity Procedural Mesh Builders
// ----------------------------------------------------
function createCatMesh() {
    const group = new THREE.Group();

    // 1. Body (Orange Sphere)
    const bodyGeo = new THREE.SphereGeometry(0.42, 16, 16);
    bodyGeo.scale(1.0, 0.85, 1.3);
    const catOrange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.7 }); // Orange
    const body = new THREE.Mesh(bodyGeo, catOrange);
    body.position.y = 0.35;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // 2. White Belly
    const bellyGeo = new THREE.SphereGeometry(0.34, 12, 12);
    bellyGeo.scale(0.8, 0.75, 0.95);
    const catWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
    const belly = new THREE.Mesh(bellyGeo, catWhite);
    belly.position.set(0, 0.26, -0.2);
    group.add(belly);

    // 3. Head
    const headGeo = new THREE.SphereGeometry(0.3, 16, 16);
    const head = new THREE.Mesh(headGeo, catOrange);
    head.position.set(0, 0.58, -0.55);
    head.castShadow = true;
    group.add(head);

    // Muzzle
    const muzzleGeo = new THREE.SphereGeometry(0.14, 12, 12);
    muzzleGeo.scale(1.2, 0.8, 0.8);
    const muzzle = new THREE.Mesh(muzzleGeo, catWhite);
    muzzle.position.set(0, 0.51, -0.78);
    group.add(muzzle);

    // Nose
    const noseGeo = new THREE.SphereGeometry(0.04, 8, 8);
    const nose = new THREE.Mesh(noseGeo, new THREE.MeshBasicMaterial({ color: 0xf472b6 }));
    nose.position.set(0, 0.53, -0.88);
    group.add(nose);

    // Eyes
    const eyeGeo = new THREE.SphereGeometry(0.06, 12, 12);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.13, 0.62, -0.79);
    group.add(eyeL);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.13;
    group.add(eyeR);

    // Eye Highlights
    const highlightGeo = new THREE.SphereGeometry(0.02, 8, 8);
    const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const hL = new THREE.Mesh(highlightGeo, highlightMat);
    hL.position.set(-0.11, 0.64, -0.83);
    group.add(hL);
    const hR = hL.clone();
    hR.position.x = 0.15;
    group.add(hR);

    // Ears
    const earGeo = new THREE.ConeGeometry(0.08, 0.18, 4);
    const earL = new THREE.Mesh(earGeo, catOrange);
    earL.position.set(-0.18, 0.82, -0.58);
    earL.rotation.set(0.1, -0.2, 0.2);
    group.add(earL);
    const earR = new THREE.Mesh(earGeo, catOrange);
    earR.position.set(0.18, 0.82, -0.58);
    earR.rotation.set(0.1, 0.2, -0.2);
    group.add(earR);

    const earMatInner = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.9 });
    const innerL = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 4), earMatInner);
    innerL.position.set(-0.17, 0.8, -0.61);
    innerL.rotation.set(0.1, -0.2, 0.2);
    group.add(innerL);
    const innerR = innerL.clone();
    innerR.position.x = 0.17;
    innerR.rotation.z = -0.2;
    group.add(innerR);

    // Fluffy chubby cheeks
    const cheekGeo = new THREE.SphereGeometry(0.12, 10, 10);
    const cheekL = new THREE.Mesh(cheekGeo, catOrange);
    cheekL.position.set(-0.24, 0.52, -0.62);
    group.add(cheekL);
    const cheekR = cheekL.clone();
    cheekR.position.x = 0.24;
    group.add(cheekR);

    // Whiskers (3 on each side)
    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
    for (let wIdx = 0; wIdx < 3; wIdx++) {
        // Left Whiskers
        const wL = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.35, 4), whiskerMat);
        wL.rotation.z = Math.PI / 2 + 0.15 * (wIdx - 1);
        wL.rotation.y = 0.2;
        wL.position.set(-0.25, 0.49 - wIdx * 0.03, -0.8);
        group.add(wL);

        // Right Whiskers
        const wR = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.35, 4), whiskerMat);
        wR.rotation.z = -Math.PI / 2 - 0.15 * (wIdx - 1);
        wR.rotation.y = -0.2;
        wR.position.set(0.25, 0.49 - wIdx * 0.03, -0.8);
        group.add(wR);
    }

    // Collar & Bell
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }); // Red leather collar
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 16), collarMat);
    collar.position.set(0, 0.47, -0.45);
    collar.rotation.x = Math.PI / 3;
    group.add(collar);

    const bellMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.9, roughness: 0.1 }); // Gold bell
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), bellMat);
    bell.position.set(0, 0.38, -0.58);
    group.add(bell);

    // Brown tabby stripes on body
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.8 }); // Brown
    const stripeL1 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.3), stripeMat);
    stripeL1.position.set(-0.38, 0.38, 0.1);
    stripeL1.rotation.y = 0.2;
    group.add(stripeL1);

    const stripeR1 = stripeL1.clone();
    stripeR1.position.x = 0.38;
    stripeR1.rotation.y = -0.2;
    group.add(stripeR1);

    const stripeL2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.25), stripeMat);
    stripeL2.position.set(-0.38, 0.38, -0.2);
    stripeL2.rotation.y = 0.2;
    group.add(stripeL2);

    const stripeR2 = stripeL2.clone();
    stripeR2.position.x = 0.38;
    stripeR2.rotation.y = -0.2;
    group.add(stripeR2);

    const stripeL3 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.25), stripeMat);
    stripeL3.position.set(-0.36, 0.38, 0.4);
    stripeL3.rotation.y = 0.2;
    group.add(stripeL3);

    const stripeR3 = stripeL3.clone();
    stripeR3.position.x = 0.36;
    stripeR3.rotation.y = -0.2;
    group.add(stripeR3);

    // Forehead stripes
    const stripeF1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.1), stripeMat);
    stripeF1.position.set(0, 0.72, -0.66);
    group.add(stripeF1);

    const stripeF2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.08), stripeMat);
    stripeF2.position.set(0, 0.67, -0.72);
    group.add(stripeF2);

    // 4. Stolen Fish in mouth (Enlarged by 2.0x for visibility)
    const fishGroup = new THREE.Group();
    fishGroup.position.set(0, 0.44, -0.85); // lowered and shifted forward
    fishGroup.scale.set(2.0, 2.0, 2.0); // 2.0x scale
    const fishBody = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 8), new THREE.MeshStandardMaterial({ color: 0xa1a1aa, metalness: 0.8, roughness: 0.2 }));
    fishBody.rotation.z = Math.PI / 2;
    fishGroup.add(fishBody);
    const fishTail = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 4), new THREE.MeshStandardMaterial({ color: 0x71717a }));
    fishTail.position.set(0.24, 0, 0);
    fishTail.rotation.z = -Math.PI / 2;
    fishGroup.add(fishTail);
    const fishHead = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.08, 8), new THREE.MeshStandardMaterial({ color: 0xd4d4d8 }));
    fishHead.position.set(-0.24, 0, 0);
    fishHead.rotation.z = Math.PI / 2;
    fishGroup.add(fishHead);
    group.add(fishGroup);

    // 5. Four Running Legs (with pink paw toe beans!)
    const legGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.24, 8);
    const legOffset = { x: 0.16, y: 0.15, z: 0.35 };
    const beanMat = new THREE.MeshBasicMaterial({ color: 0xfda4af }); // Pink bean pads

    const legFL = new THREE.Group();
    legFL.position.set(-legOffset.x, legOffset.y, -legOffset.z);
    const flMesh = new THREE.Mesh(legGeo, catOrange);
    flMesh.position.y = -0.06; flMesh.castShadow = true;
    legFL.add(flMesh);
    const flPaw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), catWhite);
    flPaw.position.y = -0.16; legFL.add(flPaw);
    // Toe beans FL
    for (let b = 0; b < 3; b++) {
        const bean = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), beanMat);
        bean.position.set(-0.04 + b * 0.04, -0.22, -0.04);
        legFL.add(bean);
    }
    group.add(legFL);

    const legFR = new THREE.Group();
    legFR.position.set(legOffset.x, legOffset.y, -legOffset.z);
    const frMesh = flMesh.clone(); legFR.add(frMesh);
    const frPaw = flPaw.clone(); legFR.add(frPaw);
    // Toe beans FR
    for (let b = 0; b < 3; b++) {
        const bean = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), beanMat);
        bean.position.set(-0.04 + b * 0.04, -0.22, -0.04);
        legFR.add(bean);
    }
    group.add(legFR);

    const legBL = new THREE.Group();
    legBL.position.set(-legOffset.x, legOffset.y, legOffset.z);
    const blMesh = flMesh.clone(); legBL.add(blMesh);
    const blPaw = flPaw.clone(); legBL.add(blPaw);
    // Toe beans BL
    for (let b = 0; b < 3; b++) {
        const bean = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), beanMat);
        bean.position.set(-0.04 + b * 0.04, -0.22, 0.04);
        legBL.add(bean);
    }
    group.add(legBL);

    const legBR = new THREE.Group();
    legBR.position.set(legOffset.x, legOffset.y, legOffset.z);
    const brMesh = flMesh.clone(); legBR.add(brMesh);
    const brPaw = flPaw.clone(); legBR.add(brPaw);
    // Toe beans BR
    for (let b = 0; b < 3; b++) {
        const bean = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), beanMat);
        bean.position.set(-0.04 + b * 0.04, -0.22, 0.04);
        legBR.add(bean);
    }
    group.add(legBR);

    // 6. Long Tail
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.42, 0.65);
    const tailSegment = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 8), catOrange);
    tailSegment.position.y = 0.22;
    tailSegment.rotation.x = Math.PI / 4;
    tailGroup.add(tailSegment);
    group.add(tailGroup);

    group.userData = {
        legs: [legFL, legFR, legBL, legBR],
        tail: tailGroup,
        fishGroup: fishGroup // Reference to toggle visibility in cutscene
    };

    return group;
}

function createHumanMesh() {
    const group = new THREE.Group();

    // Torso (blue grid shirt)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.3), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.8 }));
    torso.position.y = 0.65;
    torso.castShadow = true;
    group.add(torso);

    // White Apron (shopkeeper)
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.05), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 }));
    apron.position.set(0, 0.55, -0.16);
    group.add(apron);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.8 }));
    head.position.set(0, 1.1, 0);
    head.castShadow = true;
    group.add(head);

    // Hair
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.24), new THREE.MeshStandardMaterial({ color: 0x18181b }));
    hair.position.set(0, 1.25, 0);
    group.add(hair);

    // Angry facial details
    const fEyeGeo = new THREE.SphereGeometry(0.03, 8, 8);
    const fEyeMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 }); // Angry red eyes!
    const fEyeL = new THREE.Mesh(fEyeGeo, fEyeMat);
    fEyeL.position.set(-0.07, 1.14, -0.17);
    group.add(fEyeL);
    const fEyeR = fEyeL.clone();
    fEyeR.position.x = 0.07;
    group.add(fEyeR);

    // Angry angled black eyebrows
    const browMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    const browL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.02), browMat);
    browL.position.set(-0.07, 1.19, -0.19);
    browL.rotation.z = -0.22; // slant down in middle
    group.add(browL);
    const browR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.02), browMat);
    browR.position.set(0.07, 1.19, -0.19);
    browR.rotation.z = 0.22;
    group.add(browR);

    // Mustache
    const stache = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.03), browMat);
    stache.position.set(0, 1.05, -0.18);
    group.add(stache);

    // Swinging Arms
    const armGeo = new THREE.BoxGeometry(0.12, 0.5, 0.12);
    const armMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8 });
    
    const armL = new THREE.Group();
    armL.position.set(-0.31, 0.85, 0);
    const armLMesh = new THREE.Mesh(armGeo, armMat);
    armLMesh.position.y = -0.2;
    armL.add(armLMesh);
    group.add(armL);

    const armR = new THREE.Group();
    armR.position.set(0.31, 0.85, 0);
    const armRMesh = armLMesh.clone();
    armR.add(armRMesh);

    // Wooden rolling pin weapon in right arm
    const weaponGroup = new THREE.Group();
    weaponGroup.position.set(0, -0.42, -0.1);
    weaponGroup.rotation.x = Math.PI / 2; // point forward
    const stick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8),
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.9 }) // light wood
    );
    weaponGroup.add(stick);
    const handleL = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.1, 8),
        new THREE.MeshStandardMaterial({ color: 0xb45309 })
    );
    handleL.position.y = -0.25;
    weaponGroup.add(handleL);
    const handleR = handleL.clone();
    handleR.position.y = 0.25;
    weaponGroup.add(handleR);
    armR.add(weaponGroup);

    group.add(armR);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.15, 0.45, 0.15);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
    
    const legL = new THREE.Group();
    legL.position.set(-0.16, 0.35, 0);
    const legLMesh = new THREE.Mesh(legGeo, legMat);
    legLMesh.position.y = -0.2;
    legLMesh.castShadow = true;
    legL.add(legLMesh);
    group.add(legL);

    const legR = new THREE.Group();
    legR.position.set(0.16, 0.35, 0);
    const legRMesh = legLMesh.clone();
    legR.add(legRMesh);
    group.add(legR);

    group.userData = {
        arms: [armL, armR],
        legs: [legL, legR]
    };

    return group;
}

// ----------------------------------------------------
// Spawning Pools (Obstacles, Collectibles, Scenery)
// ----------------------------------------------------
function spawnObstacle() {
    if (!gameActive || gameOver) return;

    const lane = Math.floor(Math.random() * 3);
    const laneX = LANE_X_POSITIONS[lane];
    
    const rand = Math.random();
    let type;
    if (rand < 0.25) {
        type = "crate";
    } else if (rand < 0.5) {
        type = "puddle";
    } else if (rand < 0.75) {
        type = "trashcan";
    } else {
        type = "barrel";
    }
    let obstacleMesh;

    if (type === "crate") {
        // Wooden market crate obstacle
        const group = new THREE.Group();
        const crateGeo = new THREE.BoxGeometry(0.8, 0.7, 0.8);
        const crateMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.9, flatShading: true }); // wooden brown
        const crate = new THREE.Mesh(crateGeo, crateMat);
        crate.position.y = 0.35;
        crate.castShadow = true;
        crate.receiveShadow = true;
        group.add(crate);

        // Add crossbars for details
        const strutGeo = new THREE.BoxGeometry(0.84, 0.08, 0.08);
        const strutMat = new THREE.MeshStandardMaterial({ color: 0xa16207 });
        
        const strutT = new THREE.Mesh(strutGeo, strutMat);
        strutT.position.set(0, 0.35, 0.41);
        group.add(strutT);

        const strutB = strutT.clone();
        strutB.position.y = -0.35;
        group.add(strutB);
        
        obstacleMesh = group;
        obstacleMesh.userData = { type: "crate", speedOffset: 0.0 };
    } else if (type === "puddle") {
        // Slippery puddle water hazard (slows the player down, making shopkeeper catch up!)
        const puddleGeo = new THREE.RingGeometry(0.1, 0.7, 8);
        const puddleMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }); // blue water
        const puddle = new THREE.Mesh(puddleGeo, puddleMat);
        puddle.rotation.x = -Math.PI / 2;
        puddle.position.y = 0.01;
        puddle.receiveShadow = true;

        obstacleMesh = puddle;
        obstacleMesh.userData = { type: "puddle", speedOffset: 0.0 };
    } else if (type === "trashcan") {
        // Metal trash can obstacle
        const group = new THREE.Group();
        const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 }); // shiny silver metal
        
        // Can body
        const bodyGeo = new THREE.CylinderGeometry(0.35, 0.3, 0.8, 12);
        const body = new THREE.Mesh(bodyGeo, metalMat);
        body.position.y = 0.4;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);
        
        // Can lid
        const lidGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.06, 12);
        const lid = new THREE.Mesh(lidGeo, metalMat);
        lid.position.y = 0.83;
        lid.castShadow = true;
        group.add(lid);
        
        // Lid handle
        const handleGeo = new THREE.TorusGeometry(0.08, 0.02, 6, 12, Math.PI);
        const handle = new THREE.Mesh(handleGeo, metalMat);
        handle.position.set(0, 0.86, 0);
        handle.rotation.x = Math.PI / 2;
        group.add(handle);
        
        obstacleMesh = group;
        obstacleMesh.userData = { type: "crate", speedOffset: 0.0 }; // Behaves like crate
    } else {
        // Wooden market barrel
        const group = new THREE.Group();
        const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.9 }); // dark reddish wood
        const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.4 }); // dark metal rings
        
        // Barrel body
        const bodyGeo = new THREE.CylinderGeometry(0.36, 0.4, 0.85, 12);
        const body = new THREE.Mesh(bodyGeo, woodMat);
        body.position.y = 0.425;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);
        
        // Metal rings
        const ringGeo = new THREE.TorusGeometry(0.38, 0.02, 6, 16);
        
        const ring1 = new THREE.Mesh(ringGeo, steelMat);
        ring1.position.set(0, 0.2, 0);
        ring1.rotation.x = Math.PI / 2;
        group.add(ring1);
        
        const ring2 = ring1.clone();
        ring2.position.y = 0.65;
        group.add(ring2);
        
        obstacleMesh = group;
        obstacleMesh.userData = { type: "crate", speedOffset: 0.0 }; // Behaves like crate
    }

    obstacleMesh.position.set(laneX, 0.0, -60);
    scene.add(obstacleMesh);
    obstacles.push(obstacleMesh);
}

function spawnCollectible() {
    if (!gameActive || gameOver) return;

    const lane = Math.floor(Math.random() * 3);
    const laneX = LANE_X_POSITIONS[lane];
    
    // Golden fishbone collectible
    const group = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.2 }); // Gold shine

    // Spine
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8), goldMat);
    spine.rotation.x = Math.PI / 2; // flat front-to-back
    group.add(spine);

    // Head
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 4), goldMat);
    head.position.set(0, 0, -0.36);
    head.rotation.x = -Math.PI / 2;
    group.add(head);

    // Rib cross bars
    const ribGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.24, 8);
    for (let r = 0; r < 3; r++) {
        const rib = new THREE.Mesh(ribGeo, goldMat);
        rib.position.set(0, 0, -0.15 + r * 0.15);
        rib.rotation.z = Math.PI / 2;
        group.add(rib);
    }

    group.scale.set(1.8, 1.8, 1.8); // 1.8x scale for visibility on mobile
    group.position.set(laneX, 0.45, -60);
    scene.add(group);
    collectibles.push(group);
}

function spawnScenery() {
    if (!gameActive || gameOver) return;

    const side = Math.random() < 0.5 ? -1 : 1;
    // Choose buildings, market stands, plants, or clouds
    const type = Math.random() < 0.35 ? "building" : (Math.random() < 0.2 ? "stand" : (Math.random() < 0.6 ? "cloud" : "plant"));
    let sceneryMesh;
    let spawnX = side * (4.2 + Math.random() * 2.5);
    let spawnY = 0;
    let spawnZ = -60;

    if (type === "building") {
        // Procedural brick city building (single optimized mesh with windows drawn on the texture)
        const bHeight = 6.0 + Math.random() * 12.0;
        const bWidth = 3.0 + Math.random() * 2.0;
        const bDepth = 3.0 + Math.random() * 2.0;

        const bodyGeo = new THREE.BoxGeometry(bWidth, bHeight, bDepth);
        const bodyMat = new THREE.MeshStandardMaterial({
            map: brickTexture,
            roughness: 0.9
        });
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.position.y = bHeight / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        
        spawnX = side * (9.0 + Math.random() * 10.0);
        sceneryMesh = body;
        sceneryMesh.position.set(spawnX, spawnY, spawnZ);
    } else if (type === "stand") {
        // Wooden marketplace table stand with fish crates!
        const group = new THREE.Group();
        const tableMat = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.9 });
        
        // Tabletop
        const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 1.0), tableMat);
        top.position.y = 0.6;
        top.castShadow = true;
        group.add(top);

        // 4 legs
        for (let l = 0; l < 4; l++) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), tableMat);
            const lx = l % 2 === 0 ? -0.7 : 0.7;
            const lz = l < 2 ? -0.4 : 0.4;
            leg.position.set(lx, 0.3, lz);
            leg.castShadow = true;
            group.add(leg);
        }

        // Mini wooden crates on top filled with silver fish
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.16, 0.4), tableMat);
        crate.position.set(-0.3, 0.7, 0.1);
        group.add(crate);

        sceneryMesh = group;
        sceneryMesh.position.set(spawnX, spawnY, spawnZ);
    } else if (type === "cloud") {
        // Fluffy sky clouds
        const group = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
        const numBlocks = 3 + Math.floor(Math.random() * 2);
        for (let b = 0; b < numBlocks; b++) {
            const w = 2.0 + Math.random() * 2.0;
            const h = 1.0 + Math.random() * 1.0;
            const d = 1.5 + Math.random() * 1.5;
            const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            box.position.set((Math.random() * 1.6) - 0.8, (Math.random() * 0.5) - 0.25, (Math.random() * 1.6) - 0.8);
            group.add(box);
        }
        spawnY = 12.0 + Math.random() * 6.0;
        spawnX = (Math.random() * 40) - 20;
        sceneryMesh = group;
        sceneryMesh.position.set(spawnX, spawnY, -75);
    } else {
        // Potted plants/pavement bushes
        const group = new THREE.Group();
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xd97706 }));
        pot.position.y = 0.15;
        pot.castShadow = true;
        group.add(pot);

        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.9 }));
        bush.position.y = 0.4;
        bush.castShadow = true;
        group.add(bush);

        sceneryMesh = group;
        sceneryMesh.position.set(spawnX, spawnY, spawnZ);
    }

    scene.add(sceneryMesh);
    sceneryItems.push(sceneryMesh);
}

// ----------------------------------------------------
// Game State Handlers & Running Loop
// ----------------------------------------------------
function startGame() {
    logConsole("Initializing fish thief cinematic intro...");
    
    speed = SPEED_BASE;
    score = 0;
    gameOver = false;
    gameActive = false; // Start inactive during cutscene
    inIntro = true;
    introTimer = 0;
    targetLane = 1;
    chaseZ = 6.0;
    catchAnimTimer = 0;

    startScreen.classList.add("hidden");
    gameOverScreen.classList.add("hidden");

    // Audio management: stop chase/caught themes, play cropped intro theme
    if (chaseMusic) { chaseMusic.pause(); chaseMusic.currentTime = 0; }
    if (caughtMusic) { caughtMusic.pause(); caughtMusic.currentTime = 0; }
    if (introMusic) {
        introMusic.currentTime = 0; // Start at beginning of cropped file (which starts at original 1:40)
        introMusic.play().catch(err => console.log("Intro music playback blocked:", err));
    }

    // Clean scene
    obstacles.forEach(obs => removeAndDispose(obs));
    obstacles = [];
    collectibles.forEach(col => removeAndDispose(col));
    collectibles = [];
    sceneryItems.forEach(item => removeAndDispose(item));
    sceneryItems = [];
    splashParticles.forEach(p => removeAndDispose(p.mesh));
    splashParticles = [];

    // Spawn Cat player facing the shop (rotation.y = Math.PI, positive Z direction)
    if (playerCat) removeAndDispose(playerCat);
    playerCat = createCatMesh();
    playerCat.position.set(0, catBaseY, 4.0); // start at z = 4.0
    playerCat.rotation.y = Math.PI; // Face the shop
    playerCat.userData.fishGroup.visible = false; // Hide mouth fish at first
    scene.add(playerCat);

    // Spawn Angry Fishmonger at the shop table (facing positive Z towards camera, placed further back to prevent overlap)
    if (fishmonger) removeAndDispose(fishmonger);
    fishmonger = createHumanMesh();
    fishmonger.position.set(0, 0.05, 8.5); // Spaced back to 8.5
    fishmonger.rotation.y = Math.PI; // Face camera
    scene.add(fishmonger);

    // Spawn cinematic Shop Table
    if (introShop) removeAndDispose(introShop);
    introShop = new THREE.Group();
    introShop.position.set(0, 0, 7.0);
    
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.9 });
    // Tabletop
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 1.0), tableMat);
    top.position.y = 0.6;
    top.castShadow = true;
    introShop.add(top);
    // Table legs
    for (let l = 0; l < 4; l++) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), tableMat);
        const lx = l % 2 === 0 ? -0.8 : 0.8;
        const lz = l < 2 ? -0.4 : 0.4;
        leg.position.set(lx, 0.3, lz);
        leg.castShadow = true;
        introShop.add(leg);
    }
    // Wooden crate
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.16, 0.4), tableMat);
    crate.position.set(0, 0.7, 0);
    introShop.add(crate);
    
    // Fish inside crate
    shopFishMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8),
        new THREE.MeshStandardMaterial({ color: 0xa1a1aa, metalness: 0.8, roughness: 0.2 })
    );
    shopFishMesh.rotation.z = Math.PI / 2;
    shopFishMesh.position.set(0, 0.8, 0);
    introShop.add(shopFishMesh);
    
    scene.add(introShop);

    // Initial camera position for cutscene (side view looking at shop)
    camera.position.set(-2.5, 1.6, 1.5);
    camera.lookAt(new THREE.Vector3(0, 0.6, 7.0));

    logConsole("Shoplifting cutscene initiated.", "info");
}

function triggerCatch() {
    logConsole("The fishmonger caught you!", "err");
    gameActive = false;

    // Audio management: stop chase and play caught theme
    if (chaseMusic) { chaseMusic.pause(); }
    if (caughtMusic) {
        caughtMusic.currentTime = 0;
        caughtMusic.play().catch(err => console.log("Caught music playback blocked:", err));
    }
    
    // Drop fish visual animation sequence triggers
    if (playerCat) {
        // Spill fish spark particles
        for (let i = 0; i < 15; i++) {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0xa1a1aa }));
            mesh.position.copy(playerCat.position).add(new THREE.Vector3(Math.random() * 0.4 - 0.2, 0.2, Math.random() * 0.4 - 0.2));
            scene.add(mesh);
            splashParticles.push({
                mesh: mesh,
                vx: Math.random() * 0.1 - 0.05,
                vy: 0.15 + Math.random() * 0.2,
                vz: Math.random() * 0.1 - 0.05,
                lifetime: 1.0
            });
        }
        removeAndDispose(playerCat);
        playerCat = null;
    }

    catchAnimTimer = 1.8; // 1.8 seconds delay
}

function updateSplashParticles() {
    for (let i = splashParticles.length - 1; i >= 0; i--) {
        const p = splashParticles[i];
        p.lifetime -= 0.016;
        p.mesh.position.x += p.vx;
        p.mesh.position.y += p.vy;
        p.mesh.position.z += p.vz;
        p.vy -= 0.008; // gravity
        
        if (p.lifetime <= 0) {
            removeAndDispose(p.mesh);
            splashParticles.splice(i, 1);
        }
    }
}

// ----------------------------------------------------
// Core Frame Loop
// ----------------------------------------------------
function gameLoop(time) {
    requestAnimationFrame(gameLoop);

    const dt = (time - lastTime) / 16.66;
    lastTime = time;

    fpsCount++;
    if (time > fpsTimer + 1000) {
        document.getElementById("fps-counter").textContent = `SYSTEM FPS: ${fpsCount}`;
        fpsCount = 0;
        fpsTimer = time;
    }

    if (inIntro) {
        introTimer += 0.016 * dt;
        
        if (introTimer < 1.8) {
            // Phase 1: Cat sneaks up (0.0 to 1.8s)
            const t = introTimer / 1.8;
            playerCat.position.z = THREE.MathUtils.lerp(4.0, 5.8, t); // sneak to 5.8 (in front of table)
            
            // Cat sneak legs swing slowly
            const sneakCycle = time * 0.008;
            playerCat.userData.legs.forEach((leg, index) => {
                leg.rotation.x = Math.sin(sneakCycle + (index % 2 === 0 ? 0 : Math.PI)) * 0.22;
            });
            playerCat.userData.tail.rotation.z = Math.sin(sneakCycle) * 0.1;

            // Camera pans slightly to track cat
            camera.position.set(
                THREE.MathUtils.lerp(-2.5, -2.0, t),
                THREE.MathUtils.lerp(1.6, 1.4, t),
                THREE.MathUtils.lerp(1.5, 3.5, t)
            );
            camera.lookAt(new THREE.Vector3(0, 0.6, playerCat.position.z + 1.5));
            
        } else if (introTimer < 2.5) {
            // Phase 2: Leap onto the table and grab the fish (1.8s to 2.5s)
            const t = (introTimer - 1.8) / 0.7;
            playerCat.position.z = THREE.MathUtils.lerp(5.8, 6.8, t); // land at center 6.8
            // Land smoothly at table surface height (0.72) to prevent clipping paws through table
            playerCat.position.y = THREE.MathUtils.lerp(catBaseY, 0.72, t) + Math.sin(t * Math.PI) * 0.45;
            
            // Camera follows close, slides back smoothly
            camera.position.set(
                THREE.MathUtils.lerp(-2.0, -1.8, t),
                THREE.MathUtils.lerp(1.4, 1.3, t),
                THREE.MathUtils.lerp(3.5, 5.0, t)
            );
            camera.lookAt(new THREE.Vector3(0, 0.6, 7.0));
            
            if (t >= 0.95 && shopFishMesh && shopFishMesh.visible) {
                // Grab the fish!
                shopFishMesh.visible = false;
                playerCat.userData.fishGroup.visible = true;
            }
            
        } else if (introTimer < 3.8) {
            // Phase 3: Land, steal, shopkeeper gets shocked (2.5s to 3.8s)
            const t = introTimer - 2.5;
            playerCat.position.y = 0.72; // Sitting perfectly on table surface (no paw clipping!)
            playerCat.position.z = 6.8;  // Spaced from shopkeeper
            playerCat.userData.tail.rotation.z = Math.sin(time * 0.03) * 0.25; // wag tail
            
            // Fishmonger angry animation (spaced at 8.5 to prevent overlapping)
            fishmonger.position.z = 8.5;
            fishmonger.userData.arms[0].rotation.x = -Math.PI / 2 + Math.sin(time * 0.04) * 0.6;
            fishmonger.userData.arms[1].rotation.x = -Math.PI / 2 + Math.cos(time * 0.04) * 0.6;
            fishmonger.position.y = 0.05 + Math.abs(Math.sin(time * 0.01)) * 0.05; // hopping in anger
            
            if (t < 0.1 && t > 0.0) {
                logConsole("FISHMONGER: HEY! THAT CHUBBY CAT STOLE MY FISH!!!", "err");
            }
            
            // Camera tracks the faceoff
            camera.position.set(-1.8, 1.3, 5.0);
            camera.lookAt(new THREE.Vector3(0, 0.6, 7.2));
            
        } else if (introTimer < 5.2) {
            // Phase 4: Run away! Cat turns around and runs to gameplay position, human chases, camera transitions (3.8s to 5.2s)
            const t = (introTimer - 3.8) / 1.4;
            
            // Cat turns to run down the street (rotation.y = 0, facing negative Z)
            playerCat.rotation.y = 0;
            playerCat.position.z = THREE.MathUtils.lerp(6.8, -2.0, t);
            
            // Jump off table smoothly to the ground (first 30% of run), then start running bounce
            if (t < 0.3) {
                const jumpT = t / 0.3;
                playerCat.position.y = THREE.MathUtils.lerp(0.72, catBaseY, jumpT) + Math.sin(jumpT * Math.PI) * 0.35;
            } else {
                playerCat.position.y = catBaseY + Math.abs(Math.sin(time * 0.018)) * 0.06;
            }
            
            // Cat legs swing fast
            const runCycle = time * 0.015;
            playerCat.userData.legs.forEach((leg, index) => {
                leg.rotation.x = Math.sin(runCycle + (index % 2 === 0 ? 0 : Math.PI)) * 0.45;
            });
            playerCat.userData.tail.rotation.z = Math.sin(runCycle) * 0.2;
            
            // Fishmonger runs after cat (runs from 8.5 to 4.0)
            fishmonger.rotation.y = 0; // Turn around to face negative Z too
            fishmonger.position.z = THREE.MathUtils.lerp(8.5, 4.0, t);
            fishmonger.position.y = 0.05 + Math.abs(Math.sin(time * 0.02)) * 0.08;
            fishmonger.userData.legs.forEach((leg, index) => {
                leg.rotation.x = Math.sin(runCycle + (index % 2 === 0 ? 0 : Math.PI)) * 0.55;
            });
            
            // Curve the fishmonger around the table to prevent clipping straight through it!
            if (t < 0.7) {
                fishmonger.position.x = Math.sin(t * Math.PI / 0.7) * 1.3;
            } else {
                fishmonger.position.x = 0;
            }
            
            // Camera transitions smoothly from cutscene to gameplay follow position
            const startCamPos = new THREE.Vector3(-1.8, 1.3, 5.0);
            const targetCamPos = new THREE.Vector3(0, 3.2, 5.0);
            camera.position.lerpVectors(startCamPos, targetCamPos, t);
            
            const startLookAt = new THREE.Vector3(0, 0.6, 7.2);
            const targetLookAt = new THREE.Vector3(0, 0.6, -6.0);
            const currentLook = new THREE.Vector3().lerpVectors(startLookAt, targetLookAt, t);
            camera.lookAt(currentLook);
            
        } else {
            // Phase 5: Transition complete, start chase!
            inIntro = false;
            gameActive = true;
            
            // Clean up cutscene shop table
            if (introShop) {
                removeAndDispose(introShop);
                introShop = null;
                shopFishMesh = null;
            }
            
            // Reset player and monger positions just to be safe
            playerCat.position.set(0, catBaseY, -2.0);
            playerCat.rotation.y = 0;
            fishmonger.position.set(0, 0.05, 4.0);
            fishmonger.rotation.y = 0;
            
            // Reset camera to exact follow
            camera.position.set(0, 3.2, 5.0);
            camera.lookAt(new THREE.Vector3(0, 0.6, -6.0));
            
            // Audio transition: stop intro cutscene music and play looped chase theme
            if (introMusic) { introMusic.pause(); }
            if (chaseMusic) {
                chaseMusic.currentTime = 0;
                chaseMusic.play().catch(err => console.log("Chase music playback blocked:", err));
            }
            
            logConsole("ESCAPE CHASE STARTED! DODGE OBSTACLES!", "warn");
        }
        
        // Render scene
        renderer.render(scene, camera);
        return; // Skip standard gameLoop updates during intro
    }

    // Delayed catch/game-over screen pop
    if (catchAnimTimer > 0) {
        catchAnimTimer -= 0.016 * dt;
        if (catchAnimTimer <= 0) {
            gameOver = true;
            finalScoreText.textContent = Math.floor(score).toString();
            gameOverScreen.classList.remove("hidden");
            logConsole("Game Over screen triggered.", "err");
        }
    }

    if (gameActive) {
        // 1. Advance score and speed
        score += 0.25 * dt;
        scoreText.textContent = `FISH STOLEN: ${Math.floor(score)}g`;
        
        speed = SPEED_BASE + (score * 0.0004);
        if (speed > SPEED_MAX) speed = SPEED_MAX;
        document.getElementById("speed_text").textContent = `SPEED: ${Math.floor(speed * 120)} KM/H`;

        // 2. Smoothly steer cat position
        const targetX = LANE_X_POSITIONS[targetLane];
        const prevX = playerCat.position.x;
        playerCat.position.x = THREE.MathUtils.lerp(playerCat.position.x, targetX, 0.16 * dt);
        
        // Lean cat body
        const roll = playerCat.position.x - prevX;
        playerCat.rotation.z = THREE.MathUtils.lerp(playerCat.rotation.z, -roll * 1.5, 0.12 * dt);

        // 3. Animate Cat running (paws, tail swinging, and body bounce/hop!)
        const runCycle = time * 0.012;
        playerCat.userData.legs.forEach((leg, index) => {
            // Alternating swings
            const swing = Math.sin(runCycle + (index % 2 === 0 ? 0 : Math.PI)) * 0.45;
            leg.rotation.x = swing;
        });
        playerCat.userData.tail.rotation.z = Math.sin(runCycle) * 0.2;
        playerCat.userData.tail.rotation.x = Math.PI / 4 + Math.sin(runCycle * 2) * 0.15; // wave tail up/down
        
        // Update jump height or bouncy ground hop
        if (isJumping) {
            playerCat.position.y += jumpVelocity * dt;
            jumpVelocity += JUMP_GRAVITY * dt;
            if (playerCat.position.y <= catBaseY) {
                playerCat.position.y = catBaseY;
                isJumping = false;
                jumpVelocity = 0.0;
            }
        } else {
            // Cute hopping animation to simulate high-quality weight physics (ground only)
            playerCat.position.y = catBaseY + Math.abs(Math.sin(runCycle * 2)) * 0.06;
        }

        // 4. Scroll cobblestone street segments
        roadSegments.forEach(segment => {
            segment.position.z += speed * dt;
            if (segment.position.z > ROAD_SEGMENT_LENGTH) {
                segment.position.z -= ROAD_SEGMENT_LENGTH * 3;
            }
        });

        // 5. Update Angry Fishmonger (chase logic & run animations)
        // Position stays at Z = playerCat.position.z + chaseZ
        fishmonger.position.z = playerCat.position.z + chaseZ;
        fishmonger.position.x = THREE.MathUtils.lerp(fishmonger.position.x, playerCat.position.x, 0.06 * dt); // lags slightly in horizontal steering
        
        const mongerCycle = time * 0.015; // swings faster
        fishmonger.userData.legs.forEach((leg, index) => {
            leg.rotation.x = Math.sin(mongerCycle + (index % 2 === 0 ? 0 : Math.PI)) * 0.55;
        });
        fishmonger.userData.arms.forEach((arm, index) => {
            arm.rotation.x = Math.sin(mongerCycle + (index % 2 === 0 ? Math.PI : 0)) * 0.45;
        });
        
        // Hopping animation to match sprinting weights
        fishmonger.position.y = 0.05 + Math.abs(Math.sin(mongerCycle * 2)) * 0.08;

        // Slowly drift shopkeeper closer (increase difficulty)
        chaseZ -= 0.0003 * dt;
        if (chaseZ < 1.8) {
            triggerCatch();
        }

        // 6. Spawn timers
        obstacleTimer -= 0.016 * dt;
        if (obstacleTimer <= 0) {
            spawnObstacle();
            obstacleTimer = 1.2 + Math.random() * 1.6;
        }

        collectibleTimer -= 0.016 * dt;
        if (collectibleTimer <= 0) {
            spawnCollectible();
            collectibleTimer = 0.8 + Math.random() * 1.2;
        }

        sceneryTimer -= 0.016 * dt;
        if (sceneryTimer <= 0) {
            spawnScenery();
            sceneryTimer = 0.4 + Math.random() * 0.4; // Optimized spawn interval to ensure 60 FPS
        }

        // Collision Checks
        playerCollider.setFromObject(playerCat);
        // tighten collider box for a fairer feel
        playerCollider.min.x += 0.08; playerCollider.max.x -= 0.08;
        playerCollider.min.z += 0.1; playerCollider.max.z -= 0.1;

        // Obstacles updates & collisions
        for (let i = obstacles.length - 1; i >= 0; i--) {
            const obs = obstacles[i];
            obs.position.z += speed * dt;

            const obsCollider = new THREE.Box3().setFromObject(obs);
            if (playerCollider.intersectsBox(obsCollider)) {
                if (obs.userData.type === "crate") {
                    // Crate crash triggers instant catch
                    logConsole("Crashed into a wooden market crate!", "err");
                    chaseZ = 1.5; // Shopkeeper instantly catches up!
                } else if (obs.userData.type === "puddle") {
                    // Puddle slide slows down cat, bringing shopkeeper closer
                    logConsole("Slipped on a water puddle! Speed reduced!", "warn");
                    chaseZ = Math.max(2.2, chaseZ - 1.2); // monger gets closer
                    speed = SPEED_BASE * 0.6; // slow down speed temporary
                    
                    // Spawn water splash particles
                    for (let s = 0; s < 5; s++) {
                        const spl = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
                        spl.position.copy(playerCat.position);
                        scene.add(spl);
                        splashParticles.push({
                            mesh: spl,
                            vx: Math.random() * 0.1 - 0.05,
                            vy: 0.08 + Math.random() * 0.1,
                            vz: speed + Math.random() * 0.1,
                            lifetime: 0.5
                        });
                    }
                    
                    // Remove puddle obstacle
                    removeAndDispose(obs);
                    obstacles.splice(i, 1);
                    continue;
                }
            }

            // Cleanup off-screen
            if (obs.position.z > 8.0) {
                removeAndDispose(obs);
                obstacles.splice(i, 1);
            }
        }

        // Collectibles updates & collisions
        for (let i = collectibles.length - 1; i >= 0; i--) {
            const col = collectibles[i];
            col.position.z += speed * dt;
            col.rotation.y += 0.04 * dt; // spin effect

            const colCollider = new THREE.Box3().setFromObject(col);
            if (playerCollider.intersectsBox(colCollider)) {
                // Collect fishbone!
                score += 50; // extra fish grams!
                chaseZ = Math.min(8.0, chaseZ + 0.8); // escape distance increases!
                logConsole("Collected a Gold Fish Bone! +50g fish, runaway distance increased!", "info");
                
                // Spawn golden sparkle collection particles
                for (let s = 0; s < 8; s++) {
                    const spk = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
                    spk.position.copy(col.position);
                    scene.add(spk);
                    splashParticles.push({
                        mesh: spk,
                        vx: Math.random() * 0.08 - 0.04,
                        vy: 0.08 + Math.random() * 0.1,
                        vz: Math.random() * 0.08 - 0.04,
                        lifetime: 0.6
                    });
                }
                
                removeAndDispose(col);
                collectibles.splice(i, 1);
                continue;
            }

            // Cleanup off-screen
            if (col.position.z > 8.0) {
                removeAndDispose(col);
                collectibles.splice(i, 1);
            }
        }

        // Scenery scroll & clean
        for (let i = sceneryItems.length - 1; i >= 0; i--) {
            const item = sceneryItems[i];
            item.position.z += speed * dt;
            if (item.position.z > 8.0) {
                removeAndDispose(item);
                sceneryItems.splice(i, 1);
            }
        }
    }

    // Always update particles
    updateSplashParticles();
    
    renderer.render(scene, camera);
}
