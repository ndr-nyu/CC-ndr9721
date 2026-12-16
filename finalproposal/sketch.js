let songs = [];
let amplitudeMeter; 
let fft;
let cachedWavePixels = []; // Cache background shapes for high performance
let videoGimme, videoWoman, videoSurvive; 
let videos = [];

// Custom visual thresholds for each song [Gimme, Woman, Survive] 
let trackSettings = [ 
    { threshold: 45, dim: 0.38, gridSize: 20 }, // Gimme: High cutoff to fix lag + extra dimming 
    { threshold: 35, dim: 0.57, gridSize: 18 }, // Woman: Medium cutoff + dimmed background 
    { threshold: 20, dim: 0.70, gridSize: 16 } // Survive: Original settings (already dark) 
];

// Define custom timing & settings for each track 
let trackData = [ 
    { title: "Gimme! Gimme! Gimme!", file: "assets/gimme.mp3", bpm: 120, offset: 1.1, p1End: 17.5, totalEnd: 38 }, 
    { title: "More Than A Woman", file: "assets/woman.mp3", bpm: 128, offset: 0.8, p1End: 9, totalEnd: 30 }, 
    { title: "I Will Survive", file: "assets/survive.mp3", bpm: 110, offset: 1.5, p1End: 23, totalEnd: 40 } 
];

let currentTrackIndex = 0; 
let song;

let notes = []; 
let noteSchedule = [];
let lanes = ['a', 's', 'd', 'f']; 
let score = 0;
let gameState = 'title'; // 'start', 'playing', 'paused'

let songStartTime = 0; // Tracks start time in milliseconds 
let pauseOffset = 0; // Tracks paused time duration

let activeRippleP1 = { x: 0, active: false, size: 0 };
let activeRipple = { x: 0, active: false, size: 0 }; // Visual burst for Phase 2

let visualHue = 180; 
let visualScale = 1.0;

let synth;
let practiceNotes = [];
let practicePitches = [329.63, 392.00, 440.00, 523.25]; // E4, G4, A4, C5 (Warm & Sweet!)
let practiceHits = 0; // Global hit tracker for practice mode
let handImg;
let bgBuffer; // Global offscreen background layer
let fontsReady = false;

let discoSparkles = []; 
let numSparkles = 65;
let discoRotation = 0; // Continuous motor angle

async function setup() {
    createCanvas(windowWidth, windowHeight);
    bgBuffer = createGraphics(width, height); // Create offscreen graphics layer
    frameRate(60); // Lock frame rate to 60 FPS for consistent animation speed

    // Preload custom font to eliminate FOUT (font flash) 
    try { 
        await document.fonts.load('16px "cooper-black-std"'); 
        await document.fonts.ready; 
    } catch (e) { 
        console.log("Font load fallback:", e); 
    } 
    textFont('"cooper-black-std", serif'); // Set font globally 
    fontsReady = true; // Gate unlock for draw()

    synth = new p5.Oscillator('sine'); 
    synth.amp(0); // Silent start volume 
    synth.start(); // Keep running continuously

    amplitudeMeter = new p5.Amplitude(); 
    fft = new p5.FFT(64);

    try {
        songs = await Promise.all([ 
            loadSound(trackData[0].file), 
            loadSound(trackData[1].file), 
            loadSound(trackData[2].file) 
        ]);

        handImg = await loadImage('assets/axon');
    } catch (err) {
        console.log("Media loading error:", err); 
    }

    // Create offscreen video element (small buffer for fast performance)
    videoGimme = createVideo(['assets/gimme_video.mp4']); 
    videoGimme.size(80, 60); 
    videoGimme.hide(); 
    videoGimme.volume(0); 
    videoGimme.elt.muted = true;
    videoGimme.elt.playsInline = true;
    
    videoWoman = createVideo(['assets/woman_video.mp4']); 
    videoWoman.size(80, 60); 
    videoWoman.hide(); 
    videoWoman.volume(0); 
    videoWoman.elt.muted = true;
    videoWoman.elt.playsInline = true;

    videoSurvive = createVideo(['assets/survive_video.mp4']); 
    videoSurvive.size(80, 60); 
    videoSurvive.hide(); // Hide raw HTML video element 
    videoSurvive.volume(0); // Mute video audio so song audio plays
    videoSurvive.elt.muted = true;
    videoSurvive.elt.playsInline = true;

    // Match array index to your song list! 
    videos = [videoGimme, videoWoman, videoSurvive]; 

    initDiscoSparkles();
}

function windowResized() { 
    resizeCanvas(windowWidth, windowHeight); 
    if (bgBuffer) {
        bgBuffer.resizeCanvas(windowWidth, windowHeight);
    }
    initDiscoSparkles(); // Re-spreads sparkles for new canvas width/height
}

function playPracticeSound(laneIndex) { 
    userStartAudio(); // Ensure Web Audio context is active! 
    if (typeof synth !== 'undefined' && synth) { 
        let freqToPlay = practicePitches[laneIndex] || 329.63; 

        synth.freq(freqToPlay); 

        // Quick attack (ramp to 0.25 volume in 0.02s) 
        synth.amp(0.25, 0.02);
        
        // Smooth decay (fade volume to 0 over 0.3s without stopping the synth!) 
        setTimeout(() => { 
            synth.amp(0, 0.3); 
        }, 30); 
    }
}

function startTrack(index) { 
    if (song) { 
        song.stop(); 
        song.paused = false;
    }
    
    currentTrackIndex = index; 
    song = songs[currentTrackIndex]; 
    song.stop();
    song.paused = false; // Workaround for p5.sound stop() leaving paused=true
    song.amp(0.8); 
    
    // Connect analyzer to selected song 
    song.connect(amplitudeMeter); 
    song.connect(fft); 
    
    // Reset game state and generate track-specific beat schedule 
    score = 0; 
    notes = []; 
    visualScale = 1.0; 
    visualHue = 180;
    activeRippleP1.active = false; 
    activeRipple.active = false;
    if (bgBuffer) bgBuffer.background(10, 8, 20);
    generateBeatSchedule(); 

    // SWITCH VIDEO BACKGROUND FOR THIS TRACK 
    for (let v of videos) { 
        if (v) v.pause(); // Pause all other videos 
    } 
    
    let currentVideo = videos[currentTrackIndex]; 
    if (currentVideo) { 
        currentVideo.time(0); // Rewind active video to 0s 
        currentVideo.loop(); // Start active video looping 
    }

    userStartAudio(); 
    song.play(); 
    songStartTime = millis(); 
    gameState = 'playing';
}

function generateBeatSchedule() { 
    noteSchedule = []; 
    let track = trackData[currentTrackIndex]; 
    let beatInterval = 60 / track.bpm; 
    
    for (let t = track.offset; t < track.totalEnd; t += beatInterval) { 
        let laneChoice = floor(random(4)); 
        noteSchedule.push({ time: t, lane: laneChoice }); 
    } 
}

function draw() {
    // Hold off drawing text until the font is 100% ready (Prevents FOUT!) 
    if (!fontsReady) { 
        background(12, 8, 24); // Clean dark club wash while waiting 
        return; 
    }

    let track = trackData[currentTrackIndex]; 
    let level = amplitudeMeter ? amplitudeMeter.getLevel() : 0; 
    let t = (gameState === 'playing' && song && song.isPlaying()) ? (millis() - songStartTime) / 1000 : 0; 
    
    background(15, 15, 30);

    // Smoothly decay visual pulse & slowly drift base color 
    visualScale = lerp(visualScale, 1.0, 0.05); 
    visualHue = (visualHue + 0.2) % 360;

    // Title Screen: 70s Disco Ball Effect 
    if (gameState === 'title') { 
        drawSubtleDiscoBackground(); 
        drawTitleScreen(); 
        return; 
    } 

   if (gameState === 'tutorial_axon') { 
        drawAxonTutorial(); 
        return; 
    } 

    if (gameState === 'tutorial_practice') { 
        drawPracticeTutorial(level); 
        return; 
    }
    
    // Song Selection Screen 
    if (gameState === 'select') { 
        drawSubtleDiscoBackground(); 
        drawSongSelectionScreen(); 
        return; 
    }

    // Centered Radial FFT Visualizer (Synesthetic Background Layer) 
    if (fft && (gameState === 'playing' || gameState === 'paused')) { 
        let spectrum = fft.analyze(); 
        drawVideoWaveformBackground();
    }

    // Spawn notes from noteSchedule based on song time 
    updateNoteSpawning(t);

    // Explicit State Switcher 
    if (gameState === 'paused') { 
        drawPauseOverlay(); 
    } else if (gameState === 'playing') { 
        if (t < track.p1End) { 
            drawKeyboardPhase1(level, t, track); 
        } else if (t >= track.p1End && t <= track.totalEnd) { 
            drawKeyboardPhase2(level, t, track); 
        } else { 
            gameState = 'score'; 
        }
    } else if (gameState === 'score') { 
        drawScoreScreen();
    } 
}

function initDiscoSparkles() { 
    discoSparkles = []; 
    for (let i = 0; i < numSparkles; i++) { 
        discoSparkles.push({ 
            angleOffset: random(TWO_PI), // 360-degree placement around the ball 
            y: random(height * 0.08, height * 0.92), // Wall height 
            radius: random(width * 0.35, width * 0.65), // Sweep width across room 
            size: random(4, 9), 
            tilt: random(-0.12, 0.12), // Slight arc curvature on walls 
            hueType: floor(random(3)) // 0: Cyan, 1: Magenta, 2: Gold/White 
        });
    } 
}

function drawSubtleDiscoBackground() { 
    push(); 
    
    // Deep Midnight Blue / Violet Club Wash 
    background(12, 8, 24); 
    
    // Initialize array if empty or screen resizes 
    if (discoSparkles.length === 0) { 
        initDiscoSparkles(); 
    } 

    // SPIN THE DISCO MOTOR IN ONE DIRECTION 
    discoRotation += 0.002;
    
    // SOFT ROTATING LIGHT BEAMS (Emitters from top-center disco ball location) 
    push(); 
    translate(width / 2, -30); // Position pivot at top center 
    noStroke(); 

    let numRays = 6; 
    for (let r = 0; r < numRays; r++) { 
        let rayAngle = discoRotation + (r * TWO_PI / numRays); 
        let rayWidth = 0.14; 
        
        fill(255, 200, 255, 12); // Soft ambient beam 
        arc(0, 0, width * 2.4, height * 2.4, rayAngle - rayWidth, rayAngle + rayWidth); }
    pop(); 
    
   // CONTINUOUS 3D LIGHT SPOTS SWEEPING ACROSS THE ROOM 
   let centerX = width / 2; 
   
   for (let i = 0; i < discoSparkles.length; i++) { 
    let s = discoSparkles[i]; 
    
    // Total angle = motor rotation + unique spot angle 
    let currentAngle = discoRotation + s.angleOffset; 
    
    // Horizontal position derived from 360-degree rotation (cos) 
    let spotX = centerX + cos(currentAngle) * s.radius; 
    
    // Slight downward latitude curve as spots sweep around the room 
    let spotY = s.y + sin(currentAngle) * (s.radius * s.tilt); 
    
    // Depth factor (sin > 0 means spot is sweeping across the front room wall) 
    let depthFactor = sin(currentAngle); 
    
    // Only draw spots when they sweep through the visible front hemisphere! 
    if (depthFactor > -0.2) { 
        let alphaVal = map(depthFactor, -0.2, 1, 10, 210); 
        let displaySize = map(depthFactor, -0.2, 1, s.size * 0.5, s.size * 1.3); 
        
        // Shimmer color selection 
        if (s.hueType === 0) { 
            fill(0, 240, 255, alphaVal); // Electric Cyan 
        } else if (s.hueType === 1) { 
            fill(255, 110, 220, alphaVal); // Hot Pink 
        } else { 
            fill(255, 250, 220, alphaVal); // Warm Gold-White 
        } 
        noStroke(); 
        circle(spotX, spotY, displaySize); 
    } 
}
    
pop();  

}

function drawTitleScreen() { 
    fill(0, 160); 
    rect(0, 0, width, height); 
    textAlign(CENTER, CENTER); 
    fill(255, 220, 0); 
    textSize(36); 
    text("✨ WELCOME TO 70s KEYBOARD DISCO ✨", width / 2, height / 2 - 20); 

    fill(200, 240, 255); 
    textSize(20); 
    text("Press ANY KEY to Start", width / 2, height / 2 + 50); 
}

function drawAxonTutorial() { 
    push(); 
    fill(10, 8, 20, 220); 
    rect(0, 0, width, height); 
    
    textAlign(CENTER, CENTER); 
    fill(255, 220, 0); 
    textSize(width > 600 ? 28 : 22); // Responsive text size
    text("INSTRUCTIONS", width / 2, 50); 
    
    // Draw your reference hand image in the center 
    if (handImg) { 
        imageMode(CENTER); 
        let displayW = width * 0.38; // Uses 38% of screen width 
        let displayH = displayW * (handImg.height / handImg.width); // Preserves aspect ratio! 
        image(handImg, width / 2, height / 2 - 10, displayW, displayH); 
    }

    // Dynamic key box placement centered on screen 
    let keyLabels = ['A', 'S', 'D', 'F']; 
    let spacing = min(width * 0.1, 80); // Scales spacing with screen width 
    let activeIndex = floor((frameCount / 25) % 4);

    for (let i = 0; i < 4; i++) { 
        let keyX = width / 2 + (i - 1.5) * spacing; 
        let isTapping = (activeIndex === i); 
        let baseY = height / 2 + 130; 
        let pressOffset = isTapping ? 6 : 0; 
        let currentY = baseY + pressOffset; 

        // Keycap Box 
        stroke(0, 255, 200); 
        strokeWeight(2); 
        if (isTapping) { 
            fill(255, 0, 150); // Active pink glow 
        } else { 
            fill(30, 20, 60); // Idle key box 
        } 
        rect(keyX - 22, currentY - 22, 44, 44, 8);

        // Key Letter 
        noStroke(); 
        fill(255); 
        textSize(20); 
        text(keyLabels[i], keyX, currentY); 
        
        // Pulsing Touch Point Circle 
        if (isTapping) { 
            fill(255, 255, 255, 200); 
            stroke(255, 0, 150); 
            strokeWeight(3); 
            ellipse(keyX, currentY - 32, 18, 18); 
        } 
    }
    
    // Instructions 
    noStroke(); 
    fill(200, 240, 255); 
    textSize(18); 
    text("Place your left hand on the keys: A, S, D, and F! \n Press ANY KEY to continue ➔", width / 2, height - 45); 
    pop();
}

function drawPracticeTutorial(level) { 
    push(); 
    // Background setup 
    fill(10, 8, 20, 200); 
    rect(0, 0, width, height); 

    textAlign(CENTER, CENTER); 
    fill(0, 255, 200); 
    textSize(width > 600 ? 28 : 22); // Responsive text size 
    text("PRACTICE MODE", width / 2, 40); 
    
    let targetY = height - 90; 
    let keyLabels = ['A', 'S', 'D', 'F']; 
    let keyCodes = [65, 83, 68, 70]; 

    // Safety array check 
    if (!practiceNotes) practiceNotes = [];
    
    // Spawn slow practice notes periodically 
    if (frameCount % 60 === 0) { 
        practiceNotes.push({ 
            lane: floor(random(4)), 
            y: 80 
        }); 
    } 
    
    // Draw Target Lines & Light Up Keys on Key Down 
    for (let i = 0; i < 4; i++) { 
        let laneX = (width / 5) * (i + 1); 
        
        // Check IF key is currently held down 
        if (keyIsDown(keyCodes[i])) { 
            fill(255, 0, 150, 220); // 💡 Pink Glow when pressed! 
            stroke(255); 
            strokeWeight(4); 
        } else { 
            fill(40, 30, 80, 160); // Idle State 
            stroke(0, 255, 200, 150); 
            strokeWeight(2); 
        } 
        
        ellipse(laneX, targetY, 50, 50); 
        
        noStroke(); 
        fill(255); 
        textSize(20); 
        text(keyLabels[i], laneX, targetY); 
    } 
    
    // Move and draw practice notes 
    for (let i = practiceNotes.length - 1; i >= 0; i--) { 
        let n = practiceNotes[i]; 
        let laneX = (width / 5) * (n.lane + 1); 
        
        fill(255, 220, 0); 
        circle(laneX, n.y, 28); 
        n.y += 5.0; // Moderate practice speed 
        
        // Clear notes off screen 
        if (n.y > height) { 
            practiceNotes.splice(i, 1); 
        } 
    } 

    // DRAW WHITE PRACTICE RIPPLE (P1 VIBE) 
    if (activeRippleP1 && activeRippleP1.active) { 
        push(); // Save styling 
        noFill(); 
        stroke(255, 255, 255, 220); // Pure white ripple stroke 
        strokeWeight(4); 
        ellipse(activeRippleP1.x, height - 90, activeRippleP1.size, activeRippleP1.size); 
        
        activeRippleP1.size += 10; // Expand circle radius 
        if (activeRippleP1.size > 200) { 
            activeRippleP1.active = false; // Reset ripple when expanded 
        } 
        pop(); // Restore canvas state 
    }

    // Show glowing transition prompt after 10 successful hits! 
    if (practiceHits >= 10) { 
        fill(0, 240, 255); // Neon cyan 
        textSize(18); 
        text("Great job! Press SPACEBAR when you're ready for the main stage ➔", width / 2, height - 35); 
    } else { 
        fill(180); 
        textSize(18); 
        text("Press SPACEBAR at any time to continue", width / 2, height - 35); 
    }

    
    
    // Prompt to start main game 
    // fill(255); 
    // textSize(18); 
    // text("Press SPACEBAR when ready to Select Track ➔", width / 2, height - 35); 
    pop(); 
}

function drawSongSelectionScreen() { 
    fill(0, 160); 
    rect(0, 0, width, height); 
    textAlign(CENTER, CENTER); 
    fill(255); 
    textSize(28); 
    text("🪩 SELECT YOUR TRACK 🪩", width / 2, 80);

    // Draw 3 Interactive Buttons 
    for (let i = 0; i < trackData.length; i++) { 
        let btnY = 180 + i * 90; 
        let isHovered = mouseX > width / 2 - 180 && mouseX < width / 2 + 180 && mouseY > btnY - 30 && mouseY < btnY + 30; 

        // Button background 
        stroke(255, 200); 
        strokeWeight(2); 
        fill(isHovered ? color(255, 0, 150, 200) : color(40, 30, 80, 180)); 
        rect(width / 2 - 180, btnY - 30, 360, 60, 12); 

        // Button text 
        noStroke(); 
        fill(255); 
        textSize(18); 
        text(`${trackData[i].title} (${trackData[i].bpm} BPM)`, width / 2, btnY); 
    } 

    // DRAW TUTORIAL BUTTON (Bottom-Left Corner) 
    let tutBtnX = 30; 
    let tutBtnY = height - 65; 
    let tutBtnW = 170; 
    let tutBtnH = 42; 

    let isTutHovered = (mouseX > tutBtnX && mouseX < tutBtnX + tutBtnW && mouseY > tutBtnY && mouseY < tutBtnY + tutBtnH); 
    
    push(); 
    if (isTutHovered) { 
        fill(255, 0, 180); // Hot pink hover glow! 
        cursor(HAND); 
    } else { 
        fill(40, 30, 60); // Deep violet default 
    } 
    stroke(255, 100); 
    strokeWeight(2); 
    rect(tutBtnX, tutBtnY, tutBtnW, tutBtnH, 8); 
        
    // Button text 
    fill(255); 
    noStroke(); 
    textAlign(CENTER, CENTER); 
    textSize(14); 
    text("📖 VIEW TUTORIAL", tutBtnX + tutBtnW / 2, tutBtnY + tutBtnH / 2); 
    pop();
        
}

function updateNoteSpawning(t) { 
    if (gameState !== 'playing') return; 
    
    let targetY = height - 80; 
    let speed = 6; 
    
    // Time in seconds for a note to travel from y=50 to targetY=520 
    let travelTime = (targetY - 50) / (speed * 60); 
    
    for (let i = noteSchedule.length - 1; i >= 0; i--) { 
        let item = noteSchedule[i]; 
        if (t >= item.time - travelTime) { 
            notes.push({ lane: item.lane, y: 50, speed: speed }); 
            noteSchedule.splice(i, 1); // Remove spawned note from schedule 
        } 
    } 
}

function drawKeyboardPhase1(level, t, track) { 
    drawLanesAndNotes(level, t, "PHASE 1: RHYTHMIC NOTES", track.p1End);

    if (activeRippleP1.active) { 
        push();
        fill(255, 40); // Soft white inner glow 
        stroke(255, 255); // Crisp pure white outline 
        strokeWeight(3 + level * 6); // Bold line thickness 
        ellipse(activeRippleP1.x, height - 80, activeRippleP1.size, activeRippleP1.size); 
        
        activeRippleP1.size += 5; // Slower growth so it lingers on screen 
        if (activeRippleP1.size > 90) { 
            activeRippleP1.active = false; 
        } 
        pop();
    }
}

function drawKeyboardPhase2(level, t, track) { 
    drawLanesAndNotes(level, t, "PHASE 2: NOTE BURST VISUALIZER", track.totalEnd);

    // Render expanding key-triggered audio-reactive ripple 
    if (activeRipple.active) { 
        push();
        noFill(); 
        stroke(255, 0, 180, 220); 
        strokeWeight(4 + level * 30); 
        ellipse(activeRipple.x, height - 80, activeRipple.size, activeRipple.size); 

        activeRipple.size += 12; 
        if (activeRipple.size > 250) { 
            activeRipple.active = false; 
        } 
        pop();
    }
}

function drawLanesAndNotes(level, t, phaseTitle, targetTime) { 
    let targetY = height - 80; 
    
    // Top timer banner 
    fill(0, 180); 
    rect(0, 0, width, 50); 
    fill(255, 220, 0); 
    textAlign(CENTER, CENTER); 
    textSize(18); 
    let remaining = max(0, targetTime - t); 
    text(`${phaseTitle} (${nf(max(0, remaining), 1, 1)}s remaining)`, width / 2, 25); 
    
    // Render lanes & target indicators 
    for (let i = 0; i < lanes.length; i++) { 
        let laneX = (width / 5) * (i + 1); 
        stroke(255, 100); 
        strokeWeight(2); 
        line(laneX, 50, laneX, height); 

        fill(100, 200, 255, 150); 
        ellipse(laneX, targetY, 40 + level * 35); 

        fill(255); 
        noStroke(); 
        textAlign(CENTER, CENTER); 
        textSize(16); 
        text(lanes[i].toUpperCase(), laneX, targetY); 
    } 

    // Move & draw active falling notes 
    for (let i = notes.length - 1; i >= 0; i--) { 
        let n = notes[i]; 
        let laneX = (width / 5) * (n.lane + 1); 

        fill(0, 255, 200); 
        circle(laneX, n.y, 30); 
        n.y += n.speed * (deltaTime / 16.66); 
        if (n.y > height) { 
            notes.splice(i, 1); 
        } 
    } 

    fill(255); 
    textSize(20); 
    textAlign(LEFT, TOP); 
    text("Score: " + score, 20, 60); 
}

function drawVideoWaveformBackground() { 
    background(10, 8, 20); 

    // Declare currentVideo at the top so the entire function can see it! 
    let currentVideo = (videos && videos.length > 0) ? videos[currentTrackIndex] : null; 
    // If no video is available yet, stop early to avoid crashing draw() 
    if (!currentVideo) return;
    
    // Get waveform array (-1 to 1) 
    let wave = fft.waveform(); 

    // Grab settings for the active track 
    let config = trackSettings[currentTrackIndex] || { threshold: 25, dim: 0.5 };

    // CONNECT TO YOUR TRACKDATA ARRAY! 
    let currentTrack = (typeof trackData !== 'undefined' && trackData) ? trackData[currentTrackIndex] : null; 
    
    // Safely grab phase timing (defaults to 30s if loading) 
    let phase1EndTime = (currentTrack && currentTrack.p1End) ? currentTrack.p1End : 30; 
    let currentTime = 0; 
    if (song && song.isPlaying()) { 
        currentTime = (typeof song.currentTime === 'number') ? song.currentTime : (millis() - songStartTime) / 1000; 
    }
    
    // Single, clean Phase 2 color setup 
    let isPhase2 = currentTime >= phase1EndTime; 
    let themeColor = isPhase2 ? color(255, 0, 180) : color(255, 255, 255);
    
    /// Only process pixels every 2nd frame to keep notes lag-free at 60 FPS! 
    if (frameCount % 2 === 0 && currentVideo.width > 0) {
        // Keep video dimensions locked to the 80x60 sample canvas even if Chrome re-fires loadedmetadata
        currentVideo.width = 80;
        currentVideo.height = 60;
        currentVideo.loadPixels(); 
        // cachedWavePixels = []; // Reset frame cache
        
        if (currentVideo.pixels && currentVideo.pixels.length > 0) {
            bgBuffer.background(10, 8, 20); // Clear offscreen layer 
            bgBuffer.noStroke();
            let gridSize = config.gridSize; 
            
            for (let y = 0; y < height; y += gridSize) { 
                for (let x = 0; x < width; x += gridSize) { 
                    
                    // Map screen coordinates back to small video pixel space 
                    let vidX = floor(map(x, 0, width, 0, currentVideo.width)); 
                    let vidY = floor(map(y, 0, height, 0, currentVideo.height)); 
                    let pixelIndex = (vidY * currentVideo.width + vidX) * 4; 
                    
                    let r = currentVideo.pixels[pixelIndex]; 
                    let g = currentVideo.pixels[pixelIndex + 1]; 
                    let b = currentVideo.pixels[pixelIndex + 2]; 
                    
                    // Grayscale brightness with boosted contrast 
                    let brightnessVal = (r + g + b) / 3; 
                    
                    // Skip pixels based on this track's custom threshold! 
                    if (brightnessVal < config.threshold) continue;
                    
                    // Determine corresponding waveform height for this column (X) 
                    let waveIndex = floor(map(x, 0, width, 0, wave.length)); 
                    let targetWaveY = map(wave[waveIndex], -1, 1, height * 0.25, height * 0.75); 
                    
                    // Check if this grid node is near the waveform height 
                    let isWavePixel = abs(y - targetWaveY) < gridSize * 1.2; 

                    let bValNorm = (brightnessVal / 255) * config.dim;

                    // DRAW DIRECTLY ONTO THE bgBuffer LAYER 
                    if (isWavePixel) { 
                        if (isPhase2) { 
                            bgBuffer.fill(255, 0, 180); // Phase 2 Hot Pink Waveform 
                        } else { 
                            bgBuffer.fill(255, 255, 255); // Phase 1 Crisp White Waveform 
                        } 
                        bgBuffer.rect(x, y, gridSize - 2, gridSize - 2, 3); 
                    } else { 
                        if (isPhase2) { 
                            // Disco Lights on Offscreen Buffer 
                            let dR = map(sin(frameCount * 0.06 + x * 0.01), -1, 1, 100, 255); 
                            let dG = map(sin(frameCount * 0.06 + y * 0.01 + 2), -1, 1, 40, 220); 
                            let dB = map(cos(frameCount * 0.06 + (x + y) * 0.005), -1, 1, 140, 255); 
                            bgBuffer.fill(dR * bValNorm, dG * bValNorm, dB * bValNorm); 
                        } else { 
                            bgBuffer.fill(brightnessVal * config.dim); 
                        } 
                        bgBuffer.rect(x, y, gridSize - 3, gridSize - 3, 2);
                    }
                } 
            } 
        }
    }   
    
    // STAMP THE PRE-RENDERED BUFFER ONTO SCREEN (1 single draw call = 60 FPS!)
    image(bgBuffer, 0, 0);
}

function drawPauseOverlay() { 
    push();
    fill(0, 150); 
    rect(0, 0, width, height); 

    noStroke();
    fill(255); 
    textAlign(CENTER, CENTER); 
    textSize(36); 
    text("⏸ GAME PAUSED ⏸ \n Press SPACE to Resume", width / 2, height / 2 - 70); 

    // BUTTON BOUNDS: "Return to Song Select" 
    let btnX = width / 2 - 120; 
    let btnY = height / 2 + 20; 
    let btnW = 240; 
    let btnH = 45; 

    // Hover effect: Brightens when mouse moves over the button! 
    let isHovered = (mouseX > btnX && mouseX < btnX + btnW && mouseY > btnY && mouseY < btnY + btnH); 
    push(); 
    if (isHovered) { 
        fill(255, 0, 180); // Hot Pink glow on hover! cursor(HAND); 
    } else { 
        fill(40, 30, 60); // Deep violet default state 
        cursor(ARROW); 
    } 
    stroke(255, 100); 
    strokeWeight(2); 
    rect(btnX, btnY, btnW, btnH, 8); // Rounded button corners 

    // Button Label 
    fill(255); 
    noStroke(); 
    textSize(16); 
    text("EXIT TO SONG MENU", width / 2, btnY + btnH / 2);
    pop();
    pop();
}

function drawScoreScreen() { 
    fill(0, 200); 
    rect(0, 0, width, height); 
    fill(255); 
    textAlign(CENTER, CENTER); 
    textSize(32); 
    text(`STAGE COMPLETE! \n Final Score: ${score}`, width / 2, height / 2 - 70); 

    // Return Button 
    let btnY = height / 2 + 50; 
    let isHovered = mouseX > width / 2 - 140 && mouseX < width / 2 + 140 && mouseY > btnY - 25 && mouseY < btnY + 25; 
    
    stroke(255); 
    strokeWeight(2); 
    fill(isHovered ? color(0, 200, 255) : color(60, 40, 100)); 
    rect(width / 2 - 140, btnY - 25, 280, 50, 10); 
    
    noStroke(); 
    fill(255); 
    textSize(18); 
    text("CHOOSE ANOTHER SONG", width / 2, btnY);
}

function mousePressed() { 
    userStartAudio(); // Unlocks the suspended audio context! 

    // Pause Menu Button Click 
    if (gameState === 'paused') { 
        let btnX = width / 2 - 120; 
        let btnY = height / 2 + 20; 
        let btnW = 240; 
        let btnH = 45; 
        
        if (mouseX > btnX && mouseX < btnX + btnW && mouseY > btnY && mouseY < btnY + btnH) { 
            if (song) {
                song.stop();
                song.paused = false;
            }
            for (let v of videos) {
                if (v) v.pause();
            }
            gameState = 'select'; 
            return; 
        } 
    }

    // Handle Song Menu Clicks 
    if (gameState === 'select') { 

        // Check if Tutorial Button was clicked 
        let tutBtnX = 30; 
        let tutBtnY = height - 65; 
        let tutBtnW = 170; 
        let tutBtnH = 42; 
        
        if (mouseX > tutBtnX && mouseX < tutBtnX + tutBtnW && mouseY > tutBtnY && mouseY < tutBtnY + tutBtnH) { 
            gameState = 'tutorial_axon'; // Re-open tutorial sequence! 
            return; 
        }

        for (let i = 0; i < trackData.length; i++) { 
            let btnY = 180 + i * 90; 
            if (mouseX > width / 2 - 180 && mouseX < width / 2 + 180 && mouseY > btnY - 30 && mouseY < btnY + 30) { 
                startTrack(i); 
                return; 
            } 
        } 
    } 
    
    // Handle Return to Menu Click on Score Screen 
    if (gameState === 'score') { 
        let btnY = height / 2 + 50; 
        if (mouseX > width / 2 - 140 && mouseX < width / 2 + 140 && mouseY > btnY - 25 && mouseY < btnY + 25) { 
            if (song) {
                song.stop();
                song.paused = false;
            }
            for (let v of videos) {
                if (v) v.pause();
            }
            gameState = 'select'; 
        } 
    } 
}

function keyPressed() { 
    // Title Screen: Any key advances to Song Selection 
    if (gameState === 'title') { 
        gameState = 'tutorial_axon'; 
        return; 
    } 

    if (gameState === 'tutorial_axon') { 
        gameState = 'tutorial_practice'; 
        return; 
    } 
    
    if (gameState === 'tutorial_practice') { 
        // Pressing SPACE exits practice mode safely 
        if (key === ' ') { 
            practiceNotes = []; // Clear array
            gameState = 'select'; 
            return; 
        } 
        
        // Pressing lane keys hits practice notes with synth sound & white ripples! 
        let targetY = height - 90; 
        let laneKeys = ['a', 's', 'd', 'f'];

        for (let i = practiceNotes.length - 1; i >= 0; i--) { 
            let n = practiceNotes[i]; 
            let matchedKey = laneKeys[n.lane]; 

            if (matchedKey && key.toLowerCase() === matchedKey && abs(n.y - targetY) < 45) { 
                // Play lightweight synth blip 
                playPracticeSound(n.lane); 
                // Spawn Phase 1 White Ripple 
                activeRippleP1 = { 
                    x: (width / 5) * (n.lane + 1), 
                    active: true, 
                    size: 15 
                }; 

                // Increment global hit counter & log to console 
                practiceHits++; 
                console.log("Current practice hits:", practiceHits); // Watch this in browser console
                
                practiceNotes.splice(i, 1); // Remove hit note 
                break; 
            } 
        } 
        return; // Stop here so it doesn't run the main game pause logic! 
    }
    
    // Toggle Pause Feature 
    if (key === ' ') { 
        userStartAudio();
        
        if (gameState === 'playing') { 
            song.pause(); 
            if (videos[currentTrackIndex]) videos[currentTrackIndex].pause();
            pauseOffset = millis() - songStartTime; 
            gameState = 'paused'; 
        } else if (gameState === 'paused') { 
            song.play(); 
            if (videos[currentTrackIndex]) videos[currentTrackIndex].loop();
            songStartTime = millis() - pauseOffset; 
            gameState = 'playing'; 
        }
        return; 
    } 
    
    // Process key hits during Phase 1 
    if (gameState === 'playing' && song && song.isPlaying()) { 
        let track = trackData[currentTrackIndex];
        let t = (millis() - songStartTime) / 1000; 
        let targetY = height - 80; 
        
        // Phase 1: Key hits on falling notes (0 to 18s) 
        for (let i = notes.length - 1; i >= 0; i--) { 
            let n = notes[i]; 
            let matchedKey = lanes[n.lane]; 

            if (key.toLowerCase() === matchedKey && abs(n.y - targetY) < 45) { 
                score += 10; 

                // Pulse background spectrum scale and shift hue on hit 
                visualScale += 0.25; 
                visualHue = (visualHue + 25) % 360; 
                
                // PHASE 1 TRIGGER: Activates white ripple during 0s to p1End 
                if (t < track.p1End) { 
                    activeRippleP1 = { 
                        x: (width / 5) * (n.lane + 1), 
                        active: true, 
                        size: 15 
                    }; 
                } 
                
                // PHASE 2 TRIGGER: Activates pink burst during p1End to totalEnd 
                else if (t >= track.p1End && t <= track.totalEnd) { 
                    activeRipple = { 
                        x: (width / 5) * (n.lane + 1), 
                        active: true, 
                        size: 20 
                    }; 
                }
                
                notes.splice(i, 1);
            } 
        } 
    } 
}