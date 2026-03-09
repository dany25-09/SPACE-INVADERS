new p5(function(p) {
  // ---- CONFIG ----
  const W = 700, H = 500;
  const COLS = 9, ROWS = 4;
  const CELL_W = 60, CELL_H = 50;
  const ENEMY_START_X = 60;
  const ENEMY_START_Y = 55;
  const SHOOT_COOLDOWN = 18; // frames between player shots
  const ENEMY_SHOOT_BASE = 0.0012; // prob per enemy per frame
  const MAX_LIVES = 3;

  // ---- STATE ----
  let player, bullets, enemyBullets, enemies, explosions, particles;
  let stars = [];
  let score, lives, gameState;
  let enemyDir, enemySpeed;
  let shootTimer;
  let wave;
  let flashTimer = 0;
  let highScore = 0;

  // ---- SPRITE DATA (pixel art 8x8) ----
  // 0=transparent, 1=main, 2=accent
  const SPRITES = {
    a: [ // alien type A (rows 0-1)
      [0,0,1,0,0,0,1,0],
      [0,0,0,1,1,0,0,0],
      [0,1,1,1,1,1,1,0],
      [1,1,0,1,1,0,1,1],
      [1,1,1,1,1,1,1,1],
      [0,1,0,1,1,0,1,0],
      [1,0,0,0,0,0,0,1],
      [0,1,0,0,0,0,1,0],
    ],
    b: [ // alien type B (rows 2-3)
      [0,1,0,0,0,0,1,0],
      [1,0,1,0,0,1,0,1],
      [1,1,1,1,1,1,1,1],
      [1,0,1,1,1,1,0,1],
      [1,1,1,1,1,1,1,1],
      [0,1,1,0,0,1,1,0],
      [1,0,0,0,0,0,0,1],
      [0,1,0,0,0,0,1,0],
    ],
  };

  function drawSprite(sprite, x, y, sz, col1, col2) {
    p.noStroke();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        let v = sprite[r][c];
        if (v === 0) continue;
        p.fill(v === 1 ? col1 : col2);
        p.rect(x + c * sz, y + r * sz, sz, sz);
      }
    }
  }

  function drawPlayerSprite(x, y) {
    // simple triangle ship pixel art
    let sz = 3;
    let px = x - 12, py = y - 12;
    p.noStroke();
    // body
    p.fill(0, 230, 0);
    p.rect(px+9, py+6, sz*2, sz*4);
    // wings
    p.rect(px+3, py+9, sz*3, sz*3);
    p.rect(px+12, py+9, sz*3, sz*3);
    // tip
    p.rect(px+9, py+3, sz*2, sz);
    p.rect(px+9, py, sz*2, sz);
    // cannon
    p.fill(0, 255, 100);
    p.rect(px+10, py-3, sz, sz*3);
    // engine glow
    p.fill(0, 255, 200, 180);
    p.ellipse(x, y + 14, 8, 5);
  }

  // ---- CLASSES ----
  class Player {
    constructor() {
      this.x = W / 2; this.y = H - 38;
      this.dir = 0; this.speed = 5;
      this.invincible = 0; // frames of invincibility after hit
    }
    show() {
      if (this.invincible > 0 && p.frameCount % 6 < 3) return;
      drawPlayerSprite(this.x, this.y);
    }
    move() {
      this.x = p.constrain(this.x + this.dir * this.speed, 22, W - 22);
      if (this.invincible > 0) this.invincible--;
    }
  }

  class Bullet {
    constructor(x, y) { this.x = x; this.y = y; }
    show() {
      p.noStroke(); p.fill(0, 255, 100);
      p.rect(this.x - 2, this.y - 8, 4, 12);
      p.fill(200, 255, 200, 120);
      p.ellipse(this.x, this.y - 2, 6, 14);
    }
    move() { this.y -= 9; }
    offscreen() { return this.y < 0; }
    hits(e) {
      return p.abs(this.x - e.x) < 18 && p.abs(this.y - e.y) < 14;
    }
  }

  class EnemyBullet {
    constructor(x, y) { this.x = x; this.y = y; }
    show() {
      p.noStroke(); p.fill(255, 80, 0);
      p.rect(this.x - 2, this.y, 4, 10);
      p.fill(255, 180, 0, 100);
      p.ellipse(this.x, this.y + 5, 7, 12);
    }
    move() { this.y += 5; }
    offscreen() { return this.y > H; }
    hitsPlayer(pl) {
      if (pl.invincible > 0) return false;
      return p.abs(this.x - pl.x) < 18 && p.abs(this.y - pl.y) < 12;
    }
  }

  class Enemy {
    constructor(x, y, type) {
      this.x = x; this.y = y;
      this.type = type; // 'a' or 'b'
      this.frame = 0; this.frameTimer = 0;
    }
    show() {
      this.frameTimer++;
      if (this.frameTimer > 20) { this.frame ^= 1; this.frameTimer = 0; }
      let sp = SPRITES[this.type];
      // animate: shift row on frame
      let shifted = this.frame === 1
        ? [...sp.slice(1), sp[0]]
        : sp;
      let col1 = this.type === 'a' ? p.color(0, 220, 255) : p.color(255, 60, 220);
      let col2 = p.color(255, 255, 200);
      drawSprite(shifted, this.x - 12, this.y - 12, 3, col1, col2);
    }
    move(dir) { this.x += dir * enemySpeed; }
    get points() { return this.type === 'a' ? 10 : 20; }
  }

  class Explosion {
    constructor(x, y, col) {
      this.x = x; this.y = y;
      this.t = 0;
      this.col = col || [255, 200, 0];
    }
    show() {
      let alpha = p.map(this.t, 0, 18, 255, 0);
      let sz = p.map(this.t, 0, 18, 6, 38);
      p.noStroke();
      p.fill(this.col[0], this.col[1], this.col[2], alpha);
      p.ellipse(this.x, this.y, sz);
      p.fill(255, 255, 255, alpha * 0.6);
      p.ellipse(this.x, this.y, sz * 0.4);
    }
    update() { this.t++; }
    finished() { return this.t > 18; }
  }

  class Particle {
    constructor(x, y, col) {
      this.x = x; this.y = y;
      this.vx = p.random(-3, 3);
      this.vy = p.random(-4, 1);
      this.life = p.random(20, 40);
      this.maxLife = this.life;
      this.col = col;
      this.sz = p.random(2, 5);
    }
    show() {
      let alpha = p.map(this.life, 0, this.maxLife, 0, 220);
      p.noStroke();
      p.fill(this.col[0], this.col[1], this.col[2], alpha);
      p.ellipse(this.x, this.y, this.sz);
    }
    update() { this.x += this.vx; this.y += this.vy; this.vy += 0.15; this.life--; }
    finished() { return this.life <= 0; }
  }

  class Star {
    constructor() { this.reset(true); }
    reset(init) {
      this.x = p.random(W);
      this.y = init ? p.random(H) : 0;
      this.spd = p.random(0.4, 2);
      this.sz = p.random(1, 2.5);
      this.bright = p.random(80, 200);
    }
    show() { p.noStroke(); p.fill(this.bright); p.ellipse(this.x, this.y, this.sz); }
    move() { this.y += this.spd; if (this.y > H) this.reset(false); }
  }

  // ---- INIT ----
  function init() {
    bullets = []; enemyBullets = []; enemies = [];
    explosions = []; particles = [];
    score = 0; lives = MAX_LIVES;
    enemyDir = 1; enemySpeed = 1.2;
    shootTimer = 0; wave = 1;
    gameState = "play";
    player = new Player();
    spawnEnemies();
    if (stars.length === 0) for (let i = 0; i < 90; i++) stars.push(new Star());
  }

  function spawnEnemies() {
    enemies = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let type = r < 2 ? 'a' : 'b';
        enemies.push(new Enemy(
          ENEMY_START_X + c * CELL_W,
          ENEMY_START_Y + r * CELL_H,
          type
        ));
      }
    }
    enemySpeed = 1.2 + (wave - 1) * 0.4;
  }

  // ---- SETUP ----
  p.setup = function() {
    let cnv = p.createCanvas(W, H);
    cnv.parent(document.body);
    p.textFont('Courier New');
    init();
  };

  // ---- DRAW ----
  p.draw = function() {
    p.background(0);

    // stars
    for (let s of stars) { s.show(); s.move(); }

    // scanline effect
    for (let y = 0; y < H; y += 4) {
      p.noStroke(); p.fill(0, 0, 0, 18);
      p.rect(0, y, W, 2);
    }

    if (gameState === "gameover") { drawGameOver(); return; }
    if (gameState === "win") { drawWin(); return; }

    // --- HUD ---
    drawHUD();

    // --- PLAYER ---
    player.show(); player.move();

    // --- PLAYER BULLETS ---
    if (shootTimer > 0) shootTimer--;
    for (let i = bullets.length - 1; i >= 0; i--) {
      bullets[i].show(); bullets[i].move();
      if (bullets[i].offscreen()) bullets.splice(i, 1);
    }

    // --- ENEMY BULLETS ---
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      let eb = enemyBullets[i];
      eb.show(); eb.move();
      if (eb.hitsPlayer(player)) {
        spawnExplosion(player.x, player.y, [0, 220, 0]);
        for (let k = 0; k < 10; k++) particles.push(new Particle(player.x, player.y, [0, 255, 80]));
        lives--;
        if (lives <= 0) {
          if (score > highScore) highScore = score;
          gameState = "gameover";
        } else {
          player.invincible = 90;
          flashTimer = 12;
        }
        enemyBullets.splice(i, 1);
        continue;
      }
      if (eb.offscreen()) enemyBullets.splice(i, 1);
    }

    // --- ENEMIES ---
    let edge = false;
    let shootChance = ENEMY_SHOOT_BASE + (COLS * ROWS - enemies.length) * 0.00003;
    for (let e of enemies) {
      e.show(); e.move(enemyDir);
      if (p.random(1) < shootChance) {
        enemyBullets.push(new EnemyBullet(e.x, e.y + 14));
      }
      if (e.x > W - 25 || e.x < 25) edge = true;
      if (e.y > H - 70) { if (score > highScore) highScore = score; gameState = "gameover"; }
    }
    if (edge) {
      enemyDir *= -1;
      for (let e of enemies) e.y += 18;
      enemySpeed = p.min(enemySpeed * 1.08, 6);
    }

    // --- COLLISIONS ---
    for (let i = enemies.length - 1; i >= 0; i--) {
      for (let j = bullets.length - 1; j >= 0; j--) {
        if (bullets[j].hits(enemies[i])) {
          let col = enemies[i].type === 'a' ? [0, 200, 255] : [255, 60, 200];
          spawnExplosion(enemies[i].x, enemies[i].y, col);
          for (let k = 0; k < 8; k++) particles.push(new Particle(enemies[i].x, enemies[i].y, col));
          score += enemies[i].points;
          enemies.splice(i, 1);
          bullets.splice(j, 1);
          break;
        }
      }
    }

    // --- EXPLOSIONS & PARTICLES ---
    for (let i = explosions.length - 1; i >= 0; i--) {
      explosions[i].show(); explosions[i].update();
      if (explosions[i].finished()) explosions.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      particles[i].show(); particles[i].update();
      if (particles[i].finished()) particles.splice(i, 1);
    }

    // flash on hit
    if (flashTimer > 0) {
      p.fill(255, 0, 0, p.map(flashTimer, 0, 12, 0, 80));
      p.rect(0, 0, W, H);
      flashTimer--;
    }

    // --- NEXT WAVE ---
    if (enemies.length === 0) {
      wave++;
      enemyBullets = [];
      spawnEnemies();
    }
  };

  function spawnExplosion(x, y, col) {
    explosions.push(new Explosion(x, y, col));
  }

  function drawHUD() {
    // score
    p.noStroke(); p.fill(0, 255, 200);
    p.textSize(16); p.textAlign(p.LEFT);
    p.text("SCORE " + score, 12, 22);
    // hi score
    p.fill(255, 220, 0);
    p.textAlign(p.CENTER);
    p.text("HI " + p.max(highScore, score), W / 2, 22);
    // wave
    p.fill(200, 100, 255);
    p.textAlign(p.RIGHT);
    p.text("WAVE " + wave, W - 12, 22);
    // lives
    for (let i = 0; i < lives; i++) {
      drawPlayerSprite(W - 22 - i * 28, H - 14);
    }
    // divider
    p.stroke(0, 255, 200, 40); p.strokeWeight(1);
    p.line(0, 30, W, 30);
    p.line(0, H - 28, W, H - 28);
    p.noStroke();
  }

  function drawGameOver() {
    p.textAlign(p.CENTER);
    p.fill(255, 40, 40);
    p.textSize(52);
    p.text("GAME OVER", W / 2, H / 2 - 30);
    p.fill(255, 200, 0);
    p.textSize(20);
    p.text("SCORE: " + score + "   HI: " + highScore, W / 2, H / 2 + 10);
    p.fill(0, 255, 200, 180 + 60 * p.sin(p.frameCount * 0.1));
    p.textSize(16);
    p.text("PRESS  R  TO RESTART", W / 2, H / 2 + 50);
  }

  function drawWin() {
    p.textAlign(p.CENTER);
    p.fill(0, 255, 100);
    p.textSize(52);
    p.text("YOU WIN!", W / 2, H / 2 - 30);
    p.fill(255, 220, 0);
    p.textSize(20);
    p.text("SCORE: " + score, W / 2, H / 2 + 10);
    p.fill(0, 255, 200, 180 + 60 * p.sin(p.frameCount * 0.1));
    p.textSize(16);
    p.text("PRESS  R  TO PLAY AGAIN", W / 2, H / 2 + 50);
  }

  // ---- INPUT ----
  p.keyPressed = function() {
    if (p.key === 'r' || p.key === 'R') { init(); return; }
    if (gameState !== "play") return;
    if (p.keyCode === p.LEFT_ARROW) player.dir = -1;
    if (p.keyCode === p.RIGHT_ARROW) player.dir = 1;
    if (p.key === ' ' && shootTimer === 0) {
      bullets.push(new Bullet(player.x, player.y - 16));
      shootTimer = SHOOT_COOLDOWN;
    }
  };

  p.keyReleased = function() {
    if (p.keyCode === p.LEFT_ARROW && player.dir === -1) player.dir = 0;
    if (p.keyCode === p.RIGHT_ARROW && player.dir === 1) player.dir = 0;
  };
});