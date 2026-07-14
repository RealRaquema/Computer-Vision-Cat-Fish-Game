// ----------------------------------------------------
// Fish Thief 3D: MediaPipe Hand Telemetry Tracker
// ----------------------------------------------------

let videoElement, canvasElement, canvasCtx;
let cameraStatus, calibrateBtn, startBtn;
let leftBar, rightBar, centerBar;
let leftPctText, rightPctText, centerPctText;

// Hand tracking calibration state
let calibratedCenterX = 0.5; // Default center (normalized)
let calibratedCenterY = 0.5;
let lastHandX = 0.5;
let lastHandY = 0.5;
let isCalibrated = false;
const STEER_THRESHOLD = 0.085; // Movement threshold for lane switching
const JUMP_THRESHOLD = 0.12; // Swipe up threshold

document.addEventListener("DOMContentLoaded", () => {
    videoElement = document.getElementById("webcam");
    canvasElement = document.getElementById("camera-overlay");
    canvasCtx = canvasElement.getContext("2d");
    
    cameraStatus = document.getElementById("camera-status");
    calibrateBtn = document.getElementById("calibrate-btn");
    startBtn = document.getElementById("start-btn");
    
    leftBar = document.getElementById("left-bar");
    rightBar = document.getElementById("right-bar");
    centerBar = document.getElementById("center-bar");

    // Click calibration handler
    calibrateBtn.addEventListener("click", calibrateHandCenter);
    
    // Keybind calibration handler (Press 'C')
    window.addEventListener("keydown", (e) => {
        if (e.key === "c" || e.key === "C") {
            calibrateHandCenter();
        }
    });



    // Match canvas display resolution
    resizeOverlayCanvas();
    window.addEventListener("resize", resizeOverlayCanvas);

    // Initialise MediaPipe Hands
    initMediaPipe();
});

function resizeOverlayCanvas() {
    if (!canvasElement) return;
    canvasElement.width = canvasElement.parentElement.clientWidth;
    canvasElement.height = canvasElement.parentElement.clientHeight;
}

function calibrateHandCenter() {
    calibratedCenterX = lastHandX;
    calibratedCenterY = lastHandY;
    isCalibrated = true;
    logConsole(`CALIBRATION COMPLETE: Center X anchored at ${(calibratedCenterX * 100).toFixed(1)}%, Center Y anchored at ${(calibratedCenterY * 100).toFixed(1)}%`, "warn");
}

// ----------------------------------------------------
// MediaPipe Hands Initialization
// ----------------------------------------------------
function initMediaPipe() {
    logConsole("Initializing MediaPipe Hands tracker...");
    
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;
    logConsole(`Device detected: ${isMobile ? "MOBILE" : "DESKTOP"}. Optimizing tracker...`);

    const hands = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({
        maxNumHands: 1,
        modelComplexity: isMobile ? 0 : 1, // Lite model on mobile for performance
        minDetectionConfidence: isMobile ? 0.5 : 0.6,
        minTrackingConfidence: isMobile ? 0.5 : 0.6
    });

    hands.onResults(onHandResults);

    // Capture WebCam feed
    const camera = new Camera(videoElement, {
        onFrame: async () => {
            await hands.send({ image: videoElement });
        },
        facingMode: 'user', // Enforce front-facing camera on mobile
        width: isMobile ? 320 : 640, // Low resolution on mobile for 60 FPS
        height: isMobile ? 240 : 480
    });

    camera.start()
        .then(() => {
            cameraStatus.classList.add("hidden");
            logConsole("Webcam sensor activated successfully!");
            
            // Fix: Start button text was stuck in awaiting webcam state
            if (startBtn) {
                startBtn.textContent = "START CHASE";
                startBtn.classList.remove("blink");
            }
        })
        .catch(err => {
            cameraStatus.textContent = "CAMERA ERROR: " + err.message;
            cameraStatus.style.color = "#ef4444";
            logConsole("Webcam connection failed: " + err.message, "err");
            
            // Let them play anyway (using keyboard controls)
            if (startBtn) {
                startBtn.textContent = "START GAME (KEYBOARD)";
                startBtn.classList.remove("blink");
            }
        });
}

// ----------------------------------------------------
// Hand Tracking Frame Callback
// ----------------------------------------------------
function onHandResults(results) {
    // Clear canvas overlay
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);

    // The browser natively displays the mirrored video element behind this canvas.

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        // MediaPipe tracks landmarks in normalized coordinates (0.0 to 1.0)
        // Hand joints skeleton drawing
        const landmarks = results.multiHandLandmarks[0];
        drawHandSkeleton(landmarks);

        // Middle finger MCP joint (landmark 9) is the most stable reference point for hand position
        const referenceJoint = landmarks[9];
        lastHandX = referenceJoint.x;
        lastHandY = referenceJoint.y;

        // Visualise calibrated center vertical anchor line
        drawCalibratedLine();

        // Check for vertical swipe-up jump trigger
        const displacementY = calibratedCenterY - lastHandY;
        if (displacementY > JUMP_THRESHOLD) {
            if (window.triggerCatJump) {
                window.triggerCatJump();
            }
        }

        // Calculate horizontal displacement relative to calibrated center (mirrored)
        const displacement = lastHandX - calibratedCenterX;

        // Telemetry dashboards calculation
        let leftPct = 0;
        let rightPct = 0;
        let centerPct = 100;
        let activeLane = 1; // Center default

        if (displacement > STEER_THRESHOLD) {
            // Steering Left
            leftPct = Math.min(100, Math.floor(((displacement - STEER_THRESHOLD) / 0.15) * 100));
            centerPct = Math.max(0, 100 - leftPct);
            activeLane = 0; // Left Lane
        } else if (displacement < -STEER_THRESHOLD) {
            // Steering Right
            rightPct = Math.min(100, Math.floor(((Math.abs(displacement) - STEER_THRESHOLD) / 0.15) * 100));
            centerPct = Math.max(0, 100 - rightPct);
            activeLane = 2; // Right Lane
        } else {
            // Aligned Center
            const centerAlignmentRatio = 1 - (Math.abs(displacement) / STEER_THRESHOLD);
            centerPct = Math.floor(centerAlignmentRatio * 100);
        }

        // Steer the 3D game
        window.steerToLane(activeLane);

        // Update telemetry dashboard HTML meters
        leftBar.style.width = `${leftPct}%`;
        rightBar.style.width = `${rightPct}%`;
        centerBar.style.width = `${centerPct}%`;
        
        // Update calibration button helper message if first detection
        if (!isCalibrated) {
            calibrateBtn.textContent = "CALIBRATE HAND CENTER NOW";
            calibrateBtn.style.background = "linear-gradient(135deg, #f97316 0%, #ea580c 100%)";
            calibrateBtn.style.color = "#fff";
        }
    }
}

// ----------------------------------------------------
// Skeleton Drawing Helpers
// ----------------------------------------------------
function drawHandSkeleton(landmarks) {
    const w = canvasElement.width;
    const h = canvasElement.height;

    // Define connection paths
    const connections = [
        [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
        [0, 5], [5, 6], [6, 7], [7, 8],       // Index
        [5, 9], [9, 10], [10, 11], [11, 12],  // Middle
        [9, 13], [13, 14], [14, 15], [15, 16], // Ring
        [13, 17], [17, 18], [18, 19], [19, 20], // Pinky
        [0, 17] // Palm wrap
    ];

    // Draw connection lines (glowing orange)
    canvasCtx.strokeStyle = "#ea580c";
    canvasCtx.lineWidth = 3;
    canvasCtx.shadowColor = "#f97316";
    canvasCtx.shadowBlur = 10;
    
    connections.forEach(([i, j]) => {
        const x1 = (1 - landmarks[i].x) * w; // Mirror coordinates
        const y1 = landmarks[i].y * h;
        const x2 = (1 - landmarks[j].x) * w;
        const y2 = landmarks[j].y * h;
        
        canvasCtx.beginPath();
        canvasCtx.moveTo(x1, y1);
        canvasCtx.lineTo(x2, y2);
        canvasCtx.stroke();
    });

    // Draw joint nodes (cream white spheres)
    canvasCtx.fillStyle = "#fffbeb";
    canvasCtx.shadowBlur = 5;
    for (let i = 0; i < landmarks.length; i++) {
        const x = (1 - landmarks[i].x) * w;
        const y = landmarks[i].y * h;
        
        canvasCtx.beginPath();
        canvasCtx.arc(x, y, 5, 0, 2 * Math.PI);
        canvasCtx.fill();
    }
    
    // Reset shadow
    canvasCtx.shadowBlur = 0;
}

// Draw a dashed vertical line showing calibrated hand center
function drawCalibratedLine() {
    const w = canvasElement.width;
    const h = canvasElement.height;
    
    const calibratedX = (1 - calibratedCenterX) * w; // Mirror coordinates
    const calibratedY = calibratedCenterY * h;
    
    // 1. Draw vertical steer alignment center line
    canvasCtx.strokeStyle = isCalibrated ? "#ea580c" : "#fbd38d"; // Orange if calibrated, Cream if not
    canvasCtx.setLineDash([6, 6]);
    canvasCtx.lineWidth = 2;
    
    canvasCtx.beginPath();
    canvasCtx.moveTo(calibratedX, 0);
    canvasCtx.lineTo(calibratedX, h);
    canvasCtx.stroke();

    // 2. Draw horizontal jump alignment center line
    canvasCtx.strokeStyle = "rgba(234, 88, 12, 0.45)";
    canvasCtx.beginPath();
    canvasCtx.moveTo(0, calibratedY);
    canvasCtx.lineTo(w, calibratedY);
    canvasCtx.stroke();
    
    // 3. Draw current hand pointer reference node (with actual X and Y tracking!)
    const currentX = (1 - lastHandX) * w;
    const currentY = lastHandY * h;
    canvasCtx.strokeStyle = "#ea580c";
    canvasCtx.setLineDash([]);
    canvasCtx.beginPath();
    canvasCtx.arc(currentX, currentY, 10, 0, 2 * Math.PI);
    canvasCtx.stroke();
    
    // 4. Draw horizontal jump limit line (Purple)
    canvasCtx.strokeStyle = "rgba(168, 85, 247, 0.6)"; // Purple boundary
    canvasCtx.setLineDash([4, 4]);
    canvasCtx.beginPath();
    canvasCtx.moveTo(0, calibratedY - JUMP_THRESHOLD * h);
    canvasCtx.lineTo(w, calibratedY - JUMP_THRESHOLD * h);
    canvasCtx.stroke();
    
    // 5. Draw horizontal steering limits (Red/Blue boundaries)
    canvasCtx.strokeStyle = "rgba(220, 38, 38, 0.4)"; // Red left limit boundary
    canvasCtx.setLineDash([2, 4]);
    canvasCtx.beginPath();
    canvasCtx.moveTo(calibratedX - STEER_THRESHOLD * w, 0);
    canvasCtx.lineTo(calibratedX - STEER_THRESHOLD * w, h);
    canvasCtx.stroke();

    canvasCtx.strokeStyle = "rgba(2, 132, 199, 0.4)"; // Blue right limit boundary
    canvasCtx.beginPath();
    canvasCtx.moveTo(calibratedX + STEER_THRESHOLD * w, 0);
    canvasCtx.lineTo(calibratedX + STEER_THRESHOLD * w, h);
    canvasCtx.stroke();
}
