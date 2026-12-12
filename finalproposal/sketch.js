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
let handImg;
let bgBuffer; // Global offscreen background layer

let discoSparkles = []; 
let numSparkles = 55;

async function setup() {
    createCanvas(windowWidth, windowHeight);
    bgBuffer = createGraphics(width, height); // Create offscreen graphics layer

    await document.fonts.ready;
    textFont('"cooper-black-std", serif'); // Custom font for retro disco vibe

    synth = new p5.Oscillator('sine'); 
    synth.amp(0); // Silent start volume 
    synth.start(); // Keep running continuously

    songs = await Promise.all([ 
        loadSound(trackData[0].file), 
        loadSound(trackData[1].file), 
        loadSound(trackData[2].file) 
    ]);
 
    amplitudeMeter = new p5.Amplitude(); 
    fft = new p5.FFT(64);

    handImg = await loadImage('assets/axon');

    // Create offscreen video element (small buffer for fast performance)
    videoGimme = createVideo(['assets/gimme_video.mp4']); 
    videoGimme.size(80, 60); 
    videoGimme.hide(); 
    videoGimme.volume(0); 
    
    videoWoman = createVideo(['assets/woman_video.mp4']); 
    videoWoman.size(80, 60); 
    videoWoman.hide(); 
    videoWoman.volume(0); 

    videoSurvive = createVideo(['assets/survive_video.mp4']); 
    videoSurvive.size(80, 60); 
    videoSurvive.hide(); // Hide raw HTML video element 
    videoSurvive.volume(0); // Mute video audio so song audio plays

    // Match array index to your song list! 
    videos = [videoGimme, videoWoman, videoSurvive]; 
}

function windowResized() { 
    resizeCanvas(windowWidth, windowHeight); 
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
    if (song && song.isPlaying()) { 
        song.stop(); 
    }
    
    currentTrackIndex = index; 
    song = songs[currentTrackIndex]; 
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

// function drawDiscoBall() { 
//     push(); 
//     translate(width / 2, 120); 
    
//     // Soft outer glow 
//     fill(255, 255, 255, 15); 
//     noStroke(); 
//     circle(0, 0, 180 + sin(frameCount * 0.05) * 10); 
    
//     // Main ball body 
//     fill(180, 190, 210, 60); 
//     stroke(255, 100); 
//     strokeWeight(1); 
//     circle(0, 0, 140);

//     // Rotating specular facets 
//     let t = frameCount * 0.02; 
//     for (let x = -60; x <= 60; x += 20) { 
//         for (let y = -60; y <= 60; y += 20) { 
//             if (dist(0, 0, x, y) < 65) { 
//                 let spark = sin(t + x + y) * 120 + 135; 
//                 fill(spark, spark, 255, 80); 
//                 rect(x - 6, y - 6, 12, 12, 2); 
//             } 
//         } 
//     } 
    
//     pop(); 
// }

function initDiscoSparkles() { 
    discoSparkles = []; 
    for (let i = 0; i < numSparkles; i++) { 
        discoSparkles.push({ 
            x: random(width), 
            y: random(height), 
            size: random(3, 9), // Small, delicate dots 
            speedY: random(-0.6, -0.2), 
            swaySpeed: random(0.01, 0.03),
            pulseOffset: random(1000) // Unique twinkle timing 
        }); 
    } 
}

function drawSubtleDiscoBackground() { 
    push(); 
    
    // Deep Midnight Blue / Violet Club Wash 
    background(14, 10, 26); 
    
    // Initialize array if empty or screen resizes 
    if (discoSparkles.length === 0) { 
        initDiscoSparkles(); 
    } 
    
    // SOFT ROTATING LIGHT BEAMS (Emitters from top-center disco ball location) 
    push(); 
    translate(width / 2, -40); // Position pivot at top center 
    noStroke(); 

    let numRays = 5; 
    for (let r = 0; r < numRays; r++) { 
        // Slow beam rotation over time 
        let angle = (frameCount * 0.004) + (r * TWO_PI / numRays); 
        let rayWidth = 0.18; // Beam spread width 
        
        // Faint translucent pink/purple light beam (Alpha 10 stays super subtle!) 
        fill(255, 200, 255, 10); 
        arc(0, 0, width * 2.2, height * 2.2, angle - rayWidth, angle + rayWidth); 
    } 
    pop(); 
    
    // FLOATING & SWAYING LIGHT SPECKS 
    for (let i = 0; i < discoSparkles.length; i++) { 
        let s = discoSparkles[i]; 
        
        // Horizontal sway mimics a rotating disco ball sphere 
        let sway = sin(frameCount * s.swaySpeed + s.pulseOffset) * 1.5; 
        s.x += sway; 
        
        // Twinkling opacity pulse 
        let twinkleAlpha = map(sin(frameCount * 0.04 + s.pulseOffset), -1, 1, 30, 180); 
        
        // Shimmer colors: Cyan, Magenta, and Warm White 
        let colorPicker = sin(frameCount * 0.01 + s.pulseOffset); 
        if (colorPicker > 0.3) { 
            fill(0, 240, 255, twinkleAlpha); // Soft Cyan 
        } else if (colorPicker < -0.3) { 
            fill(255, 120, 220, twinkleAlpha); // Soft Magenta 
        } else { 
            fill(255, 250, 230, twinkleAlpha); // Warm Gold-White 
        } 
        
        noStroke(); 
        circle(s.x, s.y, s.size); 
        
        // Drift upward 
        s.y += s.speedY; 
        
        // Reset when floating off top edge 
        if (s.y < 0) { 
            s.y = height; s.x = random(width); 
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
    text("🪩 HAND POSITION: A, S, D, F 🪩", width / 2, 50); 
    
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
    text("Rest your left hand on A, S, D, and F! \n Press ANY KEY to open Practice Sandbox ➔", width / 2, height - 45); 
    pop();
}

function drawPracticeTutorial(level) { 
    push(); 
    // Background setup 
    fill(10, 8, 20, 200); 
    rect(0, 0, width, height); 

    textAlign(CENTER, CENTER); 
    fill(0, 255, 200); 
    textSize(22); 
    text("🎯 PRACTICE SANDBOX: Try pressing A, S, D, and F!", width / 2, 40); 
    
    let targetY = height - 90; 
    let keyLabels = ['A', 'S', 'D', 'F']; 
    let keyCodes = [65, 83, 68, 70]; 
    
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
    
    // Prompt to start main game 
    fill(255); 
    textSize(18); 
    text("Press SPACEBAR when ready to Select Track! 🎶", width / 2, height - 35); 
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
    text("⏸ GAME PAUSED ⏸ \n Press SPACE to Resume", width / 2, height / 2); 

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
    text(`🎉 STAGE COMPLETE! 🎉 \n Final Score: ${score}`, width / 2, height / 2); 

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
    text("🔄 CHOOSE ANOTHER SONG", width / 2, btnY);
}

function mousePressed() { 
    userStartAudio(); // Unlocks the suspended audio context! 
    if (song && !song.isPlaying()) { 
        song.play(); 
    }

    // Pause Menu Button Click 
    if (gameState === 'paused') { 
        let btnX = width / 2 - 120; 
        let btnY = height / 2 + 20; 
        let btnW = 240; 
        let btnH = 45; 
        
        if (mouseX > btnX && mouseX < btnX + btnW && mouseY > btnY && mouseY < btnY + btnH) { 
            if (song && song.isPlaying()) song.stop(); 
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
            if (song && song.isPlaying()) song.stop(); 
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
            pauseOffset = millis() - songStartTime; 
            gameState = 'paused'; 
        } else if (gameState === 'paused') { 
            song.play(); 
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