(function(){
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const finalScoreEl = document.getElementById('finalScore');
  const startOverlay = document.getElementById('startOverlay');
  const overOverlay = document.getElementById('overOverlay');
  const startBtn = document.getElementById('startBtn');
  const restartBtn = document.getElementById('restartBtn');

  const GRID = 20;
  let CELL = 20;
  let running = false;

  const foodPalette = ['#FF5D8F', '#FFD23F', '#5DD9FF', '#FF8B5D'];

  function resizeCanvas(){
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const size = Math.floor(rect.width);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    CELL = size / GRID;
    draw();
  }
  window.addEventListener('resize', resizeCanvas);

  // ---------- Sound (Web Audio API, synthesized, no assets needed) ----------
  let audioCtx = null;
  function getAudio(){
    if(!audioCtx){
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioCtx;
  }
  function playTone(freqStart, freqEnd, duration, type, gainVal){
    try{
      const ac = getAudio();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freqStart, ac.currentTime);
      if(freqEnd !== undefined){
        osc.frequency.exponentialRampToValueAtTime(Math.max(freqEnd,1), ac.currentTime + duration);
      }
      gain.gain.setValueAtTime(gainVal || 0.15, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
      osc.connect(gain).connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + duration);
    }catch(e){ /* audio not available, fail silently */ }
  }
  function soundEat(){ playTone(500, 900, 0.12, 'triangle', 0.18); }
  function soundTurn(){ /* intentionally silent to avoid noise spam */ }
  function soundCrash(){
    playTone(220, 60, 0.35, 'sawtooth', 0.22);
    setTimeout(()=>playTone(150,40,0.3,'square',0.15), 60);
  }
  function soundStart(){ playTone(400, 700, 0.15, 'sine', 0.12); }

  // ---------- Persistent high score (per mode) ----------
  const bestScores = { normal:0, portals:0, peaceful:0 };
  function loadBest(){
    for(const m of Object.keys(bestScores)){
      try{
        const v = localStorage.getItem('snack-best-' + m);
        if(v){ bestScores[m] = parseInt(v,10) || 0; }
      }catch(e){ /* ignore */ }
    }
    updateBestDisplay();
  }
  function saveBest(){
    try{ localStorage.setItem('snack-best-' + mode, String(bestScores[mode])); }
    catch(e){ /* ignore storage errors */ }
  }
  function updateBestDisplay(){
    bestEl.textContent = bestScores[mode] || 0;
  }

  // ---------- Game state ----------
  let snake, dir, nextDir, food, score, speed, timer, foodColor;
  let mode = 'normal';
  const startModes = document.getElementById('startModes');
  const overModes = document.getElementById('overModes');
  const BASE_SPEED = 180;
  const MIN_SPEED = 85;
  const SPEED_STEP = 3;

  function reset(){
    snake = [
      {x:9,y:10},{x:8,y:10},{x:7,y:10}
    ];
    dir = {x:1,y:0};
    nextDir = {x:1,y:0};
    score = 0;
    speed = BASE_SPEED;
    foodColor = foodPalette[0];
    placeFood();
    scoreEl.textContent = score;
  }

  function placeFood(){
    let valid = false;
    while(!valid){
      food = { x: Math.floor(Math.random()*GRID), y: Math.floor(Math.random()*GRID) };
      valid = !snake.some(s => s.x===food.x && s.y===food.y);
    }
    foodColor = foodPalette[Math.floor(Math.random()*foodPalette.length)];
  }

  function tick(){
    dir = nextDir;
    let head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    // wall handling
    const offWall = head.x < 0 || head.x >= GRID || head.y < 0 || head.y >= GRID;
    if(offWall){
      if(mode === 'normal'){
        return gameOver();
      } else {
        // portals + peaceful: wrap to the opposite side
        head.x = (head.x + GRID) % GRID;
        head.y = (head.y + GRID) % GRID;
      }
    }

    // self collision (normal + portals only; peaceful never dies)
    if(mode !== 'peaceful' && snake.some(s => s.x===head.x && s.y===head.y)){
      return gameOver();
    }

    snake.unshift(head);

    if(head.x === food.x && head.y === food.y){
      score++;
      scoreEl.textContent = score;
      soundEat();
      placeFood();
      speed = Math.max(MIN_SPEED, speed - SPEED_STEP);
      restartTimer();
      if(mode === 'peaceful' && score > (bestScores[mode] || 0)){
        bestScores[mode] = score;
        updateBestDisplay();
        saveBest();
      }
    } else {
      snake.pop();
    }

    draw();
  }

  function restartTimer(){
    clearInterval(timer);
    timer = setInterval(tick, speed);
  }

  function gameOver(){
    running = false;
    clearInterval(timer);
    soundCrash();
    if(score > (bestScores[mode] || 0)){
      bestScores[mode] = score;
      updateBestDisplay();
      saveBest();
    }
    finalScoreEl.textContent = score;
    overOverlay.classList.add('visible');
    draw();
  }

  function roundedRect(x,y,w,h,r){
    ctx.beginPath();
    ctx.moveTo(x+r, y);
    ctx.arcTo(x+w, y, x+w, y+h, r);
    ctx.arcTo(x+w, y+h, x, y+h, r);
    ctx.arcTo(x, y+h, x, y, r);
    ctx.arcTo(x, y, x+w, y, r);
    ctx.closePath();
  }

  function draw(){
    const size = GRID * CELL;
    ctx.clearRect(0,0,size,size);

    // nothing to draw until the game state exists
    if(!snake || !food) return;

    // subtle grid dots
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for(let i=0;i<GRID;i++){
      for(let j=0;j<GRID;j++){
        if((i+j)%2===0){
          ctx.fillRect(i*CELL, j*CELL, CELL, CELL);
        }
      }
    }

    // food (glowing dot)
    const fx = food.x*CELL + CELL/2;
    const fy = food.y*CELL + CELL/2;
    const grad = ctx.createRadialGradient(fx,fy,1,fx,fy,CELL*0.6);
    grad.addColorStop(0, foodColor);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx, fy, CELL*0.6, 0, Math.PI*2);
    ctx.fill();
    ctx.fillStyle = foodColor;
    ctx.beginPath();
    ctx.arc(fx, fy, CELL*0.28, 0, Math.PI*2);
    ctx.fill();

    // snake
    for(let i=snake.length-1; i>=0; i--){
      const s = snake[i];
      const t = i / Math.max(1, snake.length-1);
      const r = Math.round(76 + (34-76)*t);
      const g = Math.round(222 + (211-222)*t);
      const b = Math.round(128 + (170-128)*t);
      ctx.fillStyle = i===0 ? '#8CFF6B' : `rgb(${r},${g},${b})`;
      roundedRect(s.x*CELL+1.5, s.y*CELL+1.5, CELL-3, CELL-3, CELL*0.3);
      ctx.fill();
    }

    // eyes on head
    if(snake.length){
      const h = snake[0];
      const cx = h.x*CELL + CELL/2;
      const cy = h.y*CELL + CELL/2;
      const off = CELL*0.18;
      let e1x=cx, e1y=cy, e2x=cx, e2y=cy;
      if(dir.x===1){ e1x=cx+off; e1y=cy-off; e2x=cx+off; e2y=cy+off; }
      else if(dir.x===-1){ e1x=cx-off; e1y=cy-off; e2x=cx-off; e2y=cy+off; }
      else if(dir.y===1){ e1x=cx-off; e1y=cy+off; e2x=cx+off; e2y=cy+off; }
      else if(dir.y===-1){ e1x=cx-off; e1y=cy-off; e2x=cx+off; e2y=cy-off; }
      ctx.fillStyle = '#12261b';
      ctx.beginPath(); ctx.arc(e1x, e1y, CELL*0.09, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(e2x, e2y, CELL*0.09, 0, Math.PI*2); ctx.fill();
    }
  }

  // ---------- Input ----------
  function setDir(x,y){
    if(!running) return;
    // prevent reversing directly into self
    if(dir.x === -x && dir.y === -y) return;
    if(x === dir.x && y === dir.y) return;
    nextDir = {x,y};
    soundTurn();
  }

  window.addEventListener('keydown', (e) => {
    switch(e.key){
      case 'ArrowUp': case 'w': case 'W': setDir(0,-1); e.preventDefault(); break;
      case 'ArrowDown': case 's': case 'S': setDir(0,1); e.preventDefault(); break;
      case 'ArrowLeft': case 'a': case 'A': setDir(-1,0); e.preventDefault(); break;
      case 'ArrowRight': case 'd': case 'D': setDir(1,0); e.preventDefault(); break;
    }
  }, {passive:false});

  let touchStartX=0, touchStartY=0;
  canvas.parentElement.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    touchStartX = t.clientX; touchStartY = t.clientY;
  }, {passive:true});
  canvas.parentElement.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    if(Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
    if(Math.abs(dx) > Math.abs(dy)){
      setDir(dx > 0 ? 1 : -1, 0);
    } else {
      setDir(0, dy > 0 ? 1 : -1);
    }
  }, {passive:true});

  function selectMode(m){
    mode = m;
    updateBestDisplay();
    document.querySelectorAll('.mode-btn').forEach(b => {
      b.classList.toggle('selected', b.dataset.mode === m);
    });
  }
  document.querySelectorAll('.mode-btn').forEach(b => {
    b.addEventListener('click', () => selectMode(b.dataset.mode));
  });

  function startGame(){
    startOverlay.classList.remove('visible');
    overOverlay.classList.remove('visible');
    reset();
    running = true;
    soundStart();
    restartTimer();
    draw();
  }

  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', startGame);

  // init
  reset();
  resizeCanvas();
  loadBest();
  selectMode('normal');
  draw();
  startOverlay.classList.add('visible');
})();
