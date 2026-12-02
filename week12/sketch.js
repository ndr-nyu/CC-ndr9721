// Global variables (Global Mode) 
let classifier; 
let imageModelURL = "https://teachablemachine.withgoogle.com/models/KxCnp2AiE/"; 
let video; 
let label = "Model loading..."; 

// We use async setup (NO preload!) 
async function setup() { 
    createCanvas(640, 480); 
    
    // Load Teachable Machine classifier asynchronously 
    classifier = await ml5.imageClassifier(imageModelURL); 
    
    // Set up webcam capture and hide default video element 
    video = createCapture(VIDEO, { flipped: true }); 
    video.size(640, 480); 
    video.hide(); 
    
    // Start continuous classification 
    classifier.classifyStart(video, gotResult); 
} 

function draw() { 
    background(30); 
    
    // Draw webcam feed onto canvas 
    image(video, 0, 0, width, height); 

    // Full-screen atmosphere overlay based on gesture 
    rectMode(CORNER); 
    noStroke();
    
    // --- Conceptual Visual Output based on Gestures --- 
    if (label === "Open Palm") { 
        fill(255, 200, 0, 120); // Golden warm glow 
        rect(0, 0, width, height); 
    } else if (label === "Fist") { 
        fill(250, 50, 80, 140); // Intense crimson mood 
        rect(0, 0, width, height); 
    } else if (label === "Peace Sign") { 
        fill(50, 180, 255, 120); // Cool cyan atmosphere 
        rect(0, 0, width, height);
     } else if (label === "No Hands") { 
        fill(0, 0, 0, 80); // Subtle dimming when idle 
        rect(0, 0, width, height); 
    }
    
    // Display label overlay banner on top 
    fill(0, 0, 0, 160); 
    rect(0, 0, width, 50); 
    
    fill(255); 
    textSize(22); 
    textAlign(LEFT, CENTER); 
    text("Detected Gesture: " + label, 20, 25);
} 

// Callback function executed when ml5 returns a prediction 
function gotResult(results) { 
    if (results && results.length > 0) { 
        // [0] grabs the FIRST (top match) object in the results list!
        label = results[0].label; 
    } 
    console.log(label);
}