(function () {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const levelEl = document.getElementById("level-num");
  const overlay = document.getElementById("overlay");
  const gameover = document.getElementById("gameover");
  const victoryOvl = document.getElementById("victory");
  const finalEl = document.getElementById("final");
  const bloodOvl = document.getElementById("blood-overlay");
  const startBtn = document.getElementById("start");
  const retryBtn = document.getElementById("retry");
  const retryBtn2 = document.getElementById("retry2");

  const SCALE = 2; 
  const W = 360;
  const H = 640;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const CENTER_X = W / 2;
  const STAIR_W = 90;
  const STAIR_H = 16;
  const STAIR_RISE = 52;
  const PLAYER_ANCHOR_Y = H * 0.6;

  const BEST_KEY = "squid-stairs-best";
  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY) || "0", 10) || 0; } catch (_) {}
  bestEl.textContent = String(best);

  /* ═══ LEVEL CONFIG ═══ */
  const LEVELS = [
    { target: 12, charInterval: 380, redDuration: 2400 },
    { target: 16, charInterval: 280, redDuration: 2000 },
    { target: 20, charInterval: 200, redDuration: 1600 },
    { target: 25, charInterval: 140, redDuration: 1200 },
  ];
  const MAX_LEVEL = LEVELS.length;

  let running = false, speed = 1;
  let stairs = [], playerIndex = 0;
  let playerX = CENTER_X, targetPlayerX = CENTER_X;
  let jumpT = 0, cameraY = 0;
  let inputLocked = false, lastStepTime = 0;
  let coins = 0, totalCoins = 0, level = 0, levelCoinsNeeded = 0;
  let gameStartTime = 0, elapsedMs = 0;
  const timerValEl = document.getElementById("timer-val");

  const FULL_TEXT = "무궁화꽃이피었습니다";
  const RED_START = 6, TOTAL_LEN = FULL_TEXT.length;
  const SCROLL_FONT = '800 24px Pretendard, "Noto Sans KR", system-ui, sans-serif';
  const SCROLL_FONT_SIZE = 24;
  const SCROLL_GAP = 5;
  if (document.fonts && document.fonts.load) {
    document.fonts.load(SCROLL_FONT).catch(function () {});
  }

  let textIndex = 0, charTimer = 0, charInterval = 420;
  let dollPhase = "green", redTimer = 0, redDuration = 2600;
  let dollAngle = 0, dollTargetAngle = 0;
  let dollHeadYaw = 0; // for 3D fake turning effect
  let deathByDoll = false, deathAnim = null;
  let dollTime = 0;

  let coinFx = [], levelUpFx = null;
  let stepDust = [];
  let stars = [];

  for (let i = 0; i < 60; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 2 + 0.5, a: Math.random() });
  }

  function spawnStepDust(x, y) {
    if (cameraY) cameraY -= 4; // Screen shake
    for (let i = 0; i < 15; i++) {
        const ang = Math.random() * Math.PI;
        const sp = 50 + Math.random() * 100;
        stepDust.push({
            x, y, vx: Math.cos(ang) * sp, vy: -Math.sin(ang) * sp - 20,
            r: 1 + Math.random() * 3, life: 1, c: Math.random() < 0.5 ? "#ed1b76" : "#fde047"
        });
    }
  }

  function spawnExplosion(x, y) {
    for (let i = 0; i < 40; i++) {
        const ang = Math.random() * Math.PI * 2;
        const sp = 100 + Math.random() * 300;
        stepDust.push({
            x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
            r: 2 + Math.random() * 5, life: 1.5, c: Math.random() < 0.5 ? "#ff0000" : "#ed1b76"
        });
    }
  }

  function randomSide() { return Math.random() < 0.5 ? "left" : "right"; }
  function stairX(side, ph) {
    const off = 58 + (ph % 3) * 10;
    return side === "left" ? CENTER_X - off - STAIR_W / 2 : CENTER_X + off - STAIR_W / 2;
  }
  
  function pathRoundedRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function applyLevelConfig() {
    const cfg = LEVELS[level];
    if(!cfg) return;
    charInterval = cfg.charInterval;
    redDuration = cfg.redDuration;
    levelCoinsNeeded = cfg.target;
    if (levelEl) levelEl.textContent = String(level + 1);
  }

  function resetText() { 
      textIndex = 0; charTimer = charInterval; 
      dollPhase = "green"; redTimer = 0; 
      dollHeadYaw = Math.PI; // Face away initially
  }

  function makeStair(phase) {
    const side = randomSide();
    return { x: 0, y: 0, side, coin: true, coinValue: Math.random() < 0.2 ? 2 : 1, coinBob: Math.random() * Math.PI * 2 };
  }

  function resetGame() {
    coins = 0; totalCoins = 0; speed = 1; stairs = []; playerIndex = 0;
    playerX = CENTER_X; targetPlayerX = CENTER_X; jumpT = 0; inputLocked = false; lastStepTime = performance.now();
    deathByDoll = false; deathAnim = null; level = 0;
    gameStartTime = performance.now(); elapsedMs = 0;
    coinFx = []; levelUpFx = null; stepDust = [];
    applyLevelConfig(); resetText(); dollTime = 0;
    if(bloodOvl) bloodOvl.classList.remove('active');

    let y = PLAYER_ANCHOR_Y + STAIR_RISE * 2;
    for (let i = 0; i < 16; i++) {
        const s = makeStair(i); s.x = stairX(s.side, i); s.y = y;
        if (i === 0) s.coin = false;
        stairs.push(s); y -= STAIR_RISE;
    }
    const cur = stairs[playerIndex];
    targetPlayerX = playerX = cur.x + STAIR_W / 2;
    cameraY = cur.y - PLAYER_ANCHOR_Y;
    updateHUD();
  }

  function formatTime(ms) {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return min + ":" + String(sec).padStart(2, "0");
  }

  function updateHUD() {
    scoreEl.textContent = totalCoins;
    if (levelEl) levelEl.textContent = String(level + 1);
    if (timerValEl) timerValEl.textContent = formatTime(elapsedMs);
  }

  /* ═══ BACKGROUND (Set / Starry Sky) ═══ */
  function drawBackground(now) {
    // Dark dramatic sky for Squid Game
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#08101a"); 
    g.addColorStop(0.5, "#0b1522");
    g.addColorStop(1, "#15202b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Cute painted stars (like the set)
    ctx.save();
    for (const star of stars) {
        let sy = star.y - (cameraY * 0.05 * star.s) % H;
        if(sy < 0) sy += H; else if(sy > H) sy -= H;
        const alpha = Math.sin((now * 0.002 * star.s) + star.a * 10) * 0.5 + 0.5;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#fff";
        if(star.s > 2) ctx.fillStyle = "#fde047";
        ctx.beginPath(); ctx.arc(star.x, sy, star.s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // Wall lines / Panels (Like a closed room)
    ctx.strokeStyle = "rgba(0,0,0,0.2)";
    ctx.lineWidth = 2;
    const ty = (now * 0.01) % 100;
    for(let i=0; i<10; i++) {
        const y = i * 100 + ty - 100;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(W*0.2, 0); ctx.lineTo(W*0.2, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W*0.8, 0); ctx.lineTo(W*0.8, H); ctx.stroke();
  }

  /* ═══ STAIRS ═══ */
  function drawStair(s, isCurrent, isNext, now) {
    const top = s.y - cameraY;
    if (top < -60 || top > H + 60) return;
    
    // Pastel Pink/Green styling for steps
    const mainColor = "#ed1b76";
    const sideColor = "#b31056";
    const highlight = "#ff4d94";

    ctx.save();
    
    // 3D Block Side
    ctx.fillStyle = sideColor;
    ctx.beginPath();
    if(s.side === "left") {
        ctx.moveTo(s.x, top + 4); ctx.lineTo(s.x-10, top+STAIR_H*0.5); ctx.lineTo(s.x-10, top+STAIR_H+14); ctx.lineTo(s.x, top+STAIR_H);
    } else {
        ctx.moveTo(s.x+STAIR_W, top + 4); ctx.lineTo(s.x+STAIR_W+10, top+STAIR_H*0.5); ctx.lineTo(s.x+STAIR_W+10, top+STAIR_H+14); ctx.lineTo(s.x+STAIR_W, top+STAIR_H);
    }
    ctx.fill();

    // Front Thickness
    ctx.fillStyle = "#8a0c42";
    pathRoundedRect(s.x+2, top+STAIR_H-1, STAIR_W-4, 14, 3);
    ctx.fill();

    // Top Face
    const gx = ctx.createLinearGradient(s.x, top, s.x, top + STAIR_H);
    gx.addColorStop(0, highlight); gx.addColorStop(1, mainColor);
    pathRoundedRect(s.x, top, STAIR_W, STAIR_H, 4);
    ctx.fillStyle = gx; ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.2)"; ctx.lineWidth = 1; ctx.stroke();

    // Tiling line pattern
    ctx.fillStyle = "rgba(0,0,0,0.1)";
    for(let i=0; i<3; i++) ctx.fillRect(s.x + STAIR_W/2 - 15 + i*15, top, 2, STAIR_H);

    if (isNext) {
        ctx.shadowColor = "#fde047"; ctx.shadowBlur = 15;
        ctx.strokeStyle = "#fde047"; ctx.lineWidth = 2.5;
        pathRoundedRect(s.x - 2, top - 2, STAIR_W + 4, STAIR_H + 4, 6);
        ctx.stroke();
    }
    ctx.restore();
  }

  /* ═══ COINS (DALGONA) ═══ */
  function drawCoin(s, now) {
    if (!s.coin) return;
    const top = s.y - cameraY;
    if (top < -60 || top > H + 60) return;
    const cx = s.x + STAIR_W / 2 + Math.sin(now * 0.003 + s.coinBob) * 5;
    const cy = top - 25 + Math.cos(now * 0.005 + s.coinBob) * 5;
    
    ctx.save();
    const isBig = s.coinValue >= 2;
    
    // Cookie Body
    const r = isBig ? 14 : 11;
    ctx.shadowColor = "rgba(0,0,0,0.4)"; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#e5a755";
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    // Crumb texture
    ctx.fillStyle = "#c7863a";
    for(let i=0; i<8; i++) {
        let ax = cx + Math.cos(i) * (r*0.6); let ay = cy + Math.sin(i*2) * (r*0.6);
        ctx.beginPath(); ctx.arc(ax, ay, 1, 0, Math.PI*2); ctx.fill();
    }

    // Sugar Shape (Star/Umbrella/Triangle)
    ctx.strokeStyle = "#ffe2a8"; ctx.lineWidth = 1.5;
    if (isBig) {
        // Star or Triangle
        ctx.beginPath();
        const pts = 5; const or = r*0.55; const ir = r*0.25;
        for(let i=0; i<pts*2; i++){
            const radius = i%2===0 ? or : ir;
            const angle = i * Math.PI / pts - Math.PI/2;
            const px = cx + Math.cos(angle)*radius;
            const py = cy + Math.sin(angle)*radius;
            if(i===0) ctx.moveTo(px,py); else ctx.lineTo(px,py);
        }
        ctx.closePath(); ctx.stroke();
    } else {
        // Circle / Square
        if (s.coinBob > 3) {
            ctx.beginPath(); ctx.arc(cx, cy, r*0.4, 0, Math.PI*2); ctx.stroke();
        } else {
            ctx.strokeRect(cx - r*0.4, cy - r*0.4, r*0.8, r*0.8);
        }
    }
    
    ctx.restore();
  }

  /* ═══ GREEN TRACKSUIT PLAYER ═══ */
  function drawPlayerShadow() {
    const cur = stairs[playerIndex]; if(!cur) return;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath(); ctx.ellipse(playerX, cur.y-cameraY+2, 16, 5, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  function drawPlayer(now) {
    const cur = stairs[playerIndex]; if (!cur) return;
    const feetY = cur.y - STAIR_H + 2 - cameraY;
    const stepping = jumpT > 0;
    
    ctx.save();
    ctx.translate(playerX, feetY);
    const sq = stepping ? Math.sin((jumpT / 200) * Math.PI) * 0.1 : 0;
    ctx.scale(1 - sq, 1 + sq);
    if (cur.side !== "left") ctx.scale(-1, 1);
    
    const S = 2.4;
    const suitColor = "#2b7a5a";
    const whiteLines = "#ffffff";
    const skin = "#f5d0a9";

    // Legs
    ctx.fillStyle = suitColor;
    pathRoundedRect(-7*S, -10*S, 5*S, 10*S, 2); ctx.fill();
    pathRoundedRect(2*S, -10*S, 5*S, 10*S, 2); ctx.fill();
    // White stripes on legs
    ctx.fillStyle = whiteLines;
    ctx.fillRect(-6*S, -10*S, 1*S, 9*S); ctx.fillRect(3*S, -10*S, 1*S, 9*S);

    // Shoes (Slip-ons)
    ctx.fillStyle = "#fff";
    pathRoundedRect(-8*S, -3*S, 7*S, 3*S, 1.5); ctx.fill();
    pathRoundedRect(1*S, -3*S, 7*S, 3*S, 1.5); ctx.fill();

    // Torso (Tracksuit Top)
    ctx.fillStyle = suitColor;
    pathRoundedRect(-7*S, -22*S, 14*S, 14*S, 3); ctx.fill();
    // Jacket zipper and details
    ctx.fillStyle = "#fff";
    ctx.fillRect(-1*S, -22*S, 1*S, 14*S); // zipper
    ctx.fillStyle = "#fde047"; // Player number area
    ctx.fillRect(1*S, -20*S, 4*S, 2*S); 
    
    // Head
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, -28*S, 6*S, 0, Math.PI*2); ctx.fill();
    // Hair
    ctx.fillStyle = "#222";
    ctx.beginPath(); ctx.arc(0, -29*S, 6.2*S, Math.PI, 0); ctx.fill();
    ctx.fillRect(-6.2*S, -29*S, 2*S, 4*S); // sideburns
    
    // Face (Side view feeling)
    ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.arc(3*S, -28*S, 1*S, 0, Math.PI*2); ctx.fill(); // eye

    // Arms
    const armSwing = stepping ? Math.sin((jumpT/200)*Math.PI)*4 : 0;
    
    ctx.save(); ctx.translate(-5*S, -21*S); ctx.rotate(-armSwing * 0.1);
    ctx.fillStyle = suitColor;
    pathRoundedRect(-3*S, 0, 4.5*S, 11*S, 2); ctx.fill();
    ctx.fillStyle = whiteLines; ctx.fillRect(-2*S, 0, 1*S, 10*S); // Stripe
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(-1*S, 11*S, 2*S, 0, Math.PI*2); ctx.fill(); // Hand
    ctx.restore();
    
    ctx.save(); ctx.translate(4*S, -21*S); ctx.rotate(armSwing * 0.1);
    ctx.fillStyle = suitColor;
    pathRoundedRect(0, 0, 4.5*S, 11*S, 2); ctx.fill();
    ctx.fillStyle = whiteLines; ctx.fillRect(1*S, 0, 1*S, 10*S); // Stripe
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(2*S, 11*S, 2*S, 0, Math.PI*2); ctx.fill(); // Hand
    ctx.restore();

    ctx.restore();
  }

  /* ═══ YOUNG-HEE DOLL ═══ */
  function drawYoungHee(now) {
    const isGreen = dollPhase === "green";
    
    // Head rotation logic
    let targetYaw = isGreen ? Math.PI : 0; // PI = facing away, 0 = facing player
    // Animate yaw smoothly
    dollHeadYaw += (targetYaw - dollHeadYaw) * 0.1;

    /* scale·dy: 머리 상단이 y<0으로 나가 잘리지 않게 (논리 좌표 기준) */
    const dx = CENTER_X, dy = 188;
    const scale = 1.78;
    const bodyT = now * 0.003;

    ctx.save();
    ctx.translate(dx, dy);
    ctx.scale(scale, scale);

    // Body (Yellow Shirt, Orange Dress)
    ctx.fillStyle = "#f39c12"; // dress
    ctx.beginPath(); 
    ctx.moveTo(0, -60); ctx.lineTo(35, 10); ctx.lineTo(-35, 10); ctx.closePath(); 
    ctx.fill();
    ctx.fillStyle = "#fde047"; // shirt
    ctx.beginPath(); ctx.ellipse(0, -58, 20, 12, 0, 0, Math.PI*2); ctx.fill();

    // Arms
    ctx.fillStyle = "#fde047";
    ctx.save(); ctx.translate(-22, -55); ctx.rotate(0.3); ctx.fillRect(-6, 0, 12, 40); ctx.restore();
    ctx.save(); ctx.translate(22, -55); ctx.rotate(-0.3); ctx.fillRect(-6, 0, 12, 40); ctx.restore();

    // The Head
    ctx.save();
    ctx.translate(0, -65);
    
    // Fake 3D rotation using scale X
    const lookDir = Math.cos(dollHeadYaw); // -1 (away) to 1 (front)
    const stretch = 1 - Math.abs(Math.sin(dollHeadYaw))*0.3; // Slight squash when turning
    
    ctx.scale(lookDir > 0 ? 1 : -1, 1); // Flip if facing away horizontally? Actually just scale X to narrow/widen
    // To properly fake 3D: Front face features scale with cos(yaw), ears/back shift.
    
    // Hair Back / Base Head
    ctx.fillStyle = "#1a1a1a";
    ctx.beginPath(); ctx.arc(0, -10, 26, 0, Math.PI*2); ctx.fill();
    
    // Face Plate
    ctx.fillStyle = "#ffe0c2";
    if (lookDir > -0.5) {
      // If we can even partially see the front
      const faceW = 24 * Math.max(0, lookDir + 0.5) / 1.5;
      ctx.beginPath(); ctx.ellipse(0, -8, faceW, 22, 0, 0, Math.PI*2); ctx.fill();
      
      // Features if facing mostly front
      if (lookDir > 0.5) {
          const fx = lookDir; // Scale X for features
          // Eyes
          ctx.fillStyle = "#000";
          ctx.beginPath(); ctx.ellipse(-9*fx, -12, 3*fx, 3, 0, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(9*fx, -12, 3*fx, 3, 0, 0, Math.PI*2); ctx.fill();
          
          if(!isGreen && redTimer < redDuration - 200) {
              // Laser Eyes!
              ctx.shadowColor = "#ff0000"; ctx.shadowBlur = 10;
              ctx.fillStyle = "#ff0000";
              ctx.beginPath(); ctx.ellipse(-9*fx, -12, 4*fx, 4, 0, 0, Math.PI*2); ctx.fill();
              ctx.beginPath(); ctx.ellipse(9*fx, -12, 4*fx, 4, 0, 0, Math.PI*2); ctx.fill();
              ctx.shadowBlur = 0;
          }

          // Cheeks
          ctx.fillStyle = "rgba(255, 100, 100, 0.4)";
          ctx.beginPath(); ctx.ellipse(-14*fx, -5, 4*fx, 3, 0, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(14*fx, -5, 4*fx, 3, 0, 0, Math.PI*2); ctx.fill();
          
          // Mouth
          ctx.fillStyle = "#b31056";
          ctx.beginPath(); ctx.ellipse(0, -2, 5*fx, 2, 0, 0, Math.PI*2); ctx.fill();
      }
    }
    
    // Hair Bangs
    if (lookDir > 0) {
        ctx.fillStyle = "#111";
        ctx.beginPath(); ctx.arc(0, -20, 24, Math.PI, 0); ctx.fill();
    }
    
    // Pigtails
    // Swing based on head movement or wind
    const swingL = Math.sin(bodyT*2)*0.1 - (dollHeadYaw - Math.PI/2)*0.1;
    const swingR = Math.sin(bodyT*2.2)*0.1 + (dollHeadYaw - Math.PI/2)*0.1;
    
    const pX = 24 * Math.abs(Math.sin(dollHeadYaw)) + 5;
    
    ctx.fillStyle = "#111";
    ctx.save(); ctx.translate(-pX, -10); ctx.rotate(swingL);
    ctx.beginPath(); ctx.ellipse(0, 8, 8, 14, 0.2, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = "#8a2be2"; ctx.fillRect(-5, -5, 10, 4); // Hairband
    ctx.restore();
    
    ctx.save(); ctx.translate(pX, -10); ctx.rotate(swingR);
    ctx.beginPath(); ctx.ellipse(0, 8, 8, 14, -0.2, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = "#8a2be2"; ctx.fillRect(-5, -5, 10, 4);
    ctx.restore();

    ctx.restore(); // Head
    ctx.restore(); // Main
  }

  function drawTextScroll(now) {
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.font = SCROLL_FONT;

    const widths = [];
    let totalW = 0;
    for (let i = 0; i < TOTAL_LEN; i++) {
      const w = ctx.measureText(FULL_TEXT[i]).width;
      widths.push(w);
      totalW += w;
    }
    totalW += SCROLL_GAP * Math.max(0, TOTAL_LEN - 1);

    const padX = 16;
    const padY = 12;
    const textY = 228;
    const barH = SCROLL_FONT_SIZE + padY * 2;
    const barY = textY - barH / 2;
    const barW = totalW + padX * 2;
    const barX = CENTER_X - barW / 2;

    ctx.save();
    pathRoundedRect(barX, barY, barW, barH, 14);
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fill();
    pathRoundedRect(barX, barY, barW, barH, 14);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    pathRoundedRect(barX + 2, barY + 2, barW - 4, (barH - 4) * 0.38, 10);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fill();
    ctx.restore();

    let x = CENTER_X - totalW / 2;
    for (let i = 0; i < FULL_TEXT.length; i++) {
      const ch = FULL_TEXT[i];
      const cx = x + widths[i] / 2;
      let shakeX = 0;
      let shakeY = 0;
      if (i >= RED_START && textIndex === TOTAL_LEN) {
        shakeX = (Math.random() - 0.5) * 3;
        shakeY = (Math.random() - 0.5) * 2;
      }

      const px = Math.round(cx + shakeX);
      const py = Math.round(textY + shakeY);

      if (i < textIndex) {
        const isWarn = i >= RED_START;
        const isLast = i === TOTAL_LEN - 1;
        if (isLast && dollPhase === "red" && Math.sin(now * 0.02) > 0) {
          ctx.fillStyle = "#ff1a1a";
        } else {
          ctx.fillStyle = isWarn ? "#ff3333" : "#ffffff";
        }
        ctx.shadowColor = isWarn ? "rgba(255,40,40,0.95)" : "rgba(255,255,255,0.45)";
        ctx.shadowBlur = isWarn ? 14 : 6;
        ctx.fillText(ch, px, py);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.2)";
        ctx.fillText(ch, px, py);
      }

      x += widths[i] + SCROLL_GAP;
    }
  }

  function drawHint() {
    if (dollPhase === "red") return;
    const next = stairs[playerIndex + 1];
    if (!next || !running) return;
    const ty = next.y - cameraY - 40;
    ctx.font = "900 12px 'Outfit', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fillText(next.side === "left" ? "◀ ◀" : "▶ ▶", CENTER_X, ty);
  }

  function drawRedOverlay(now) {
    if (dollPhase === "red") {
        const pulse = Math.sin(now * 0.01) * 0.1;
        ctx.fillStyle = `rgba(255,0,0,${0.05 + pulse})`;
        ctx.fillRect(0,0,W,H);
        
        // Scope overlay
        ctx.strokeStyle = "rgba(255,0,0,0.3)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, H/2); ctx.lineTo(W, H/2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(W/2, 0); ctx.lineTo(W/2, H); ctx.stroke();
        ctx.beginPath(); ctx.arc(CENTER_X, H/2, 120, 0, Math.PI*2); ctx.stroke();
    }
  }

  /* ═══ DEATH ANIM ═══ */
  function startDeathAnim() {
    const cur = stairs[playerIndex]; if(!cur) return;
    deathAnim = { t:0, x:playerX, y:cur.y-cameraY, phase:"gunshot" };
    spawnExplosion(playerX, deathAnim.y);
    if(bloodOvl) bloodOvl.classList.add("active");
  }

  function updateDeathAnim(dt) {
    if (!deathAnim) return;
    deathAnim.t += dt;
    if (deathAnim.phase === "gunshot" && deathAnim.t > 1500) {
        deathAnim = null; endGame();
    }
  }

  function drawDeathAnim(now) {
    if (!deathAnim) return;
    ctx.fillStyle = `rgba(255,0,0,${Math.max(0, 0.5 - deathAnim.t/3000)})`;
    ctx.fillRect(0,0,W,H);
  }

  function updateDollAndText(dt) {
    dollTime += dt;
    if (deathAnim) return;
    if (dollPhase === "green") {
        charTimer -= dt;
        if (charTimer <= 0 && textIndex < TOTAL_LEN) { textIndex++; charTimer = charInterval; }
        if (textIndex >= TOTAL_LEN) { dollPhase = "red"; redTimer = redDuration; }
    } else {
        redTimer -= dt;
        if (redTimer <= 0) {
            dollPhase = "green"; textIndex = 0; charTimer = charInterval;
        }
    }
  }

  function collectCoin(stair, now) {
    if (!stair.coin) return;
    const val = stair.coinValue || 1; stair.coin = false;
    coins += val; totalCoins += val; updateHUD();
    coinFx.push({ x: stair.x + STAIR_W/2, y: stair.y - cameraY - 20, value: val, t:0 });
    if (totalCoins > best) { best = totalCoins; bestEl.textContent = String(best); try{localStorage.setItem(BEST_KEY,String(best));}catch(_){} }
    checkLevelUp(now);
  }
  
  function checkLevelUp(now) {
    const cfg = LEVELS[level];
    if (!cfg) return;
    if (coins >= cfg.target && level < MAX_LEVEL - 1) {
      coins = 0; level++; applyLevelConfig(); resetText();
      levelUpFx = { t: 0, level };
      const curSt = stairs[playerIndex];
      if (curSt) spawnExplosion(playerX, curSt.y - cameraY);
    }
    const finalCfg = LEVELS[MAX_LEVEL - 1];
    if (level === MAX_LEVEL - 1 && finalCfg && coins >= finalCfg.target) { running = false; showVictory(); }
  }

  function showVictory() {
    if (bloodOvl) bloodOvl.classList.remove("active");
    if (victoryOvl) {
      const vf = document.getElementById("v-final"); if (vf) vf.textContent = totalCoins;
      const vt = document.getElementById("v-time"); if (vt) vt.textContent = formatTime(elapsedMs);
      const vl = document.getElementById("v-level"); if (vl) vl.textContent = "Lv." + MAX_LEVEL;
      victoryOvl.classList.remove("hidden");
    }
  }

  function drawLevelBar(now) {
    const barX = 20, barY = H - 30, barW = W - 40, barH = 5;
    const cfg = LEVELS[level];
    if(!cfg) return;
    const progress = Math.min(1, coins / cfg.target);
    
    ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = "#ed1b76"; ctx.shadowColor = "#ed1b76"; ctx.shadowBlur = 8;
    ctx.fillRect(barX, barY, barW * progress, barH); ctx.shadowBlur=0;
    
    ctx.textAlign="left"; ctx.font="900 11px 'Outfit', sans-serif";
    ctx.fillStyle="#ed1b76"; ctx.fillText(`STAGE ${level+1}`, barX, barY - 8);
  }

  function drawFx(dt) {
    for (let i = stepDust.length - 1; i >= 0; i--) {
        const d = stepDust[i];
        d.x += d.vx * dt/1000; d.y += d.vy * dt/1000;
        d.vy += 800 * dt/1000; d.life -= dt * 0.0015;
        if(d.life <= 0) { stepDust.splice(i, 1); continue; }
        ctx.fillStyle = d.c; ctx.globalAlpha = d.life;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (let i = coinFx.length - 1; i >= 0; i--) {
        const f = coinFx[i]; f.t += dt;
        if(f.t > 800) { coinFx.splice(i, 1); continue; }
        const alpha = 1 - f.t/800;
        ctx.globalAlpha = alpha; ctx.fillStyle = "#fde047"; ctx.font = "900 18px 'Outfit', sans-serif";
        ctx.textAlign="center"; ctx.shadowColor = "#000"; ctx.shadowBlur=4;
        ctx.fillText("+" + f.value, f.x, f.y - (f.t*0.05));
    }
    ctx.globalAlpha = 1; ctx.shadowBlur=0;
    
    if(levelUpFx) {
        levelUpFx.t += dt;
        if(levelUpFx.t > 2000) levelUpFx = null;
        else {
            const alpha = levelUpFx.t < 200 ? levelUpFx.t/200 : (levelUpFx.t > 1500 ? 1-(levelUpFx.t-1500)/500 : 1);
            ctx.globalAlpha = Math.max(0, alpha);
            ctx.fillStyle = `rgba(0,0,0,${0.6 * alpha})`; ctx.fillRect(0,H*0.35, W, H*0.2);
            ctx.fillStyle = "#ed1b76"; ctx.font = "900 32px 'Outfit', sans-serif";
            ctx.textAlign = "center"; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 20;
            ctx.fillText("STAGE CLEAR", CENTER_X, H*0.44);
            ctx.fillStyle = "#fff"; ctx.font = "14px 'Noto Sans KR', sans-serif"; ctx.shadowBlur = 0;
            ctx.fillText("다음 단계로 진입합니다", CENTER_X, H*0.5);
            ctx.globalAlpha = 1;
        }
    }
  }

  function drawFrame(now) {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBackground(now);
    drawYoungHee(now);
    
    for (let i = 0; i < stairs.length; i++) {
        drawStair(stairs[i], i === playerIndex, i === playerIndex + 1, now);
        if (i > playerIndex) drawCoin(stairs[i], now);
    }
    drawHint();
    if (!deathAnim) { drawPlayerShadow(); drawPlayer(now); }
    
    drawTextScroll(now);
    drawLevelBar(now);
    drawRedOverlay(now);
    drawDeathAnim(now);
  }

  function step(now) {
    if (!running) return;
    const dt = Math.min(32, now - lastStepTime); lastStepTime = now;
    elapsedMs += dt;
    updateHUD();
    speed += dt * 0.000005;
    
    if (jumpT > 0) { jumpT -= dt; playerX += (targetPlayerX - playerX) * Math.min(1, (1-Math.max(0,jumpT)/200)*2.2); }
    const cur = stairs[playerIndex];
    if (cur) { cameraY += (cur.y-PLAYER_ANCHOR_Y-cameraY)*Math.min(0.28,0.018*dt); cameraY += 0.025*speed*dt; }
    
    while (stairs.length && stairs[0].y-cameraY > H+100) { stairs.shift(); playerIndex--; if(playerIndex<0) playerIndex=0; }
    let ph = stairs.length;
    while (stairs.length < 18) { const last=stairs[stairs.length-1]; const s=makeStair(ph);
      s.x=stairX(s.side,ph); s.y=last.y-STAIR_RISE; stairs.push(s); ph++; }
      
    if (stairs[playerIndex] && stairs[playerIndex].y-cameraY < -120) {
      deathByDoll = false;
      running = false;
      inputLocked = true;
      startDeathAnim();
      animateDeath(performance.now());
      return;
    }
    
    updateDollAndText(dt);
    drawFrame(now);
    drawFx(dt);
    requestAnimationFrame(step);
  }

  function tryMove(side) {
    if (!running || inputLocked || deathAnim) return;
    if (dollPhase === "red") { 
        deathByDoll = true; running = false; inputLocked = true;
        startDeathAnim(); animateDeath(performance.now()); return; 
    }
    const next = stairs[playerIndex+1]; if (!next) return;
    inputLocked = true;
    if (side === next.side) {
      playerIndex += 1; targetPlayerX = next.x + STAIR_W/2; jumpT = 200;
      collectCoin(next, performance.now());
      spawnStepDust(next.x + STAIR_W / 2, next.y - cameraY);
      setTimeout(() => { inputLocked = false; }, 140);
    } else {
      deathByDoll = false;
      running = false;
      inputLocked = true;
      startDeathAnim();
      animateDeath(performance.now());
    }
  }

  function animateDeath(now) {
    if (!deathAnim) return;
    const dt = Math.min(32, now - lastStepTime);
    lastStepTime = now;
    updateDeathAnim(dt);
    drawFrame(now);
    drawFx(dt);
    if (deathAnim) requestAnimationFrame(animateDeath);
  }

  function endGame() {
    running = false; inputLocked = false;
    if (bloodOvl) bloodOvl.classList.remove("active");
    finalEl.textContent = totalCoins;
    const ft = document.getElementById("final-time"); if (ft) ft.textContent = formatTime(elapsedMs);
    const fb = document.getElementById("final-best"); if (fb) fb.textContent = best;
    const fl = document.getElementById("final-level"); if (fl) fl.textContent = "Lv." + (level + 1);
    const msg = document.getElementById("death-reason");
    if (msg) msg.textContent = deathByDoll ? "움직임 감지. 탈락입니다." : "경로 이탈. 탈락입니다.";
    gameover.classList.remove("hidden");
  }

  function startGame() {
    overlay.classList.add("hidden"); gameover.classList.add("hidden");
    if (victoryOvl) victoryOvl.classList.add("hidden");
    resetGame(); running = true; lastStepTime = performance.now();
    requestAnimationFrame(step);
  }

  startBtn.addEventListener("click", startGame);
  retryBtn.addEventListener("click", startGame);
  if (retryBtn2) retryBtn2.addEventListener("click", startGame);
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        if (e.repeat) return;
        if (!running) startGame();
        return;
      }
      if (e.code === "ArrowLeft" || e.code === "KeyA") {
        e.preventDefault();
        tryMove("left");
      } else if (e.code === "ArrowRight" || e.code === "KeyD") {
        e.preventDefault();
        tryMove("right");
      }
    },
    true
  );
  canvas.addEventListener("pointerdown", (e) => {
    const rect = canvas.getBoundingClientRect();
    tryMove((e.clientX-rect.left)*(W/rect.width) < CENTER_X ? "left" : "right");
  }, { passive: true });

  resetGame(); drawFrame(performance.now());
})();
