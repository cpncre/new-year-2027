/* ==========================================================================
   2027 跨年特别页 · 交互脚本
   结构：工具 → 环境星野 → 烟花引擎 → 倒计时 → 心愿 → 零点彩蛋 → 初始化
   ========================================================================== */

(() => {
  'use strict';

  /* ======================================================================
     0. 常量与工具
     ====================================================================== */

  const TARGET = new Date(2027, 0, 1, 0, 0, 0, 0); // 设备本地时间 2027-01-01 00:00:00
  const TARGET_MS = TARGET.getTime();
  const YEAR_START_MS = new Date(2026, 0, 1, 0, 0, 0, 0).getTime();
  const YEAR_SPAN_MS = TARGET_MS - YEAR_START_MS;
  const TICK_MS = 250;
  const AUTO_WINDOW_MS = 5 * 60 * 1000; // 零点后 5 分钟内打开页面，仍自动补放彩蛋

  const STORAGE_KEY = 'ny2027.wishes.v1';
  const MAX_WISH_LEN = 42;
  const MAX_USER_WISHES = 3;
  const MAX_WALL_CARDS = 8;
  const DEFAULT_WISH = '愿你所念皆如愿，所行皆坦途。';

  // 彩蛋时间线（毫秒）：0 起 → 3.2s 心愿 → 6.5s 隐藏签 → 10.4s 开始淡出 → 12.0s 收尾
  const EGG_TIMING = {
    step2: 3200,
    step3: 6500,
    fadeStart: 10400,
    fadeMs: 1600,
    skipMs: 400,
    reducedFadeMs: 500,
    fireworksDuration: 10000,
  };
  EGG_TIMING.total = EGG_TIMING.fadeStart + EGG_TIMING.fadeMs;

  const SEED_WISHES = [
    { text: '愿家人平安，灯火常明，团圆不必等太久。', name: '守夜人', initial: '守', date: '12.31' },
    { text: '去年没走完的路，今年接着走。愿每一步都算数。', name: '晚风', initial: '风', date: '12.31' },
    { text: '希望 2027 的自己，比今天更勇敢一点。', name: '星野', initial: '星', date: '12.31' },
    { text: '愿所念之人，岁岁平安；所盼之事，慢慢如愿。', name: '南方来信', initial: '南', date: '12.31' },
    { text: '少一点内耗，多一点睡眠，钱包和心情都鼓起来。', name: '阿眠', initial: '眠', date: '12.31' },
  ];

  const PHASE_COPY = {
    upcoming: {
      meta: '2026.12.31 跨年夜',
      greeting: '你好，',
      lede: '旧年的最后一页，正被夜色轻轻翻过。<br class="br-desktop">把没说完的话写进心愿，然后一起等零点。',
      cap: '距离 2027 年 1 月 1 日，还有',
      sub: '零点整，烟花会自动亮起',
      hint: '彩排不会改变真实倒计时；进行中可按 <span class="key">Esc</span> 或「跳过仪式」提前结束',
      preview: '彩排零点烟花',
      headerPreview: '彩排零点',
    },
    afterglow: {
      meta: '2027.01.01 元旦',
      greeting: '新年好，',
      lede: '新年的第一缕光，已经落在你肩上。<br class="br-desktop">愿此刻的烟花，照亮你 2027 的每一段路。',
      cap: '2027 已如约而至',
      sub: '旧岁已翻篇，新的故事从今天写起',
      hint: '零点仪式已结束 · 点击「回看零点烟花」可再次点亮',
      preview: '回看零点烟花',
      headerPreview: '回看零点',
    },
  };

  const TAU = Math.PI * 2;
  const NS_SVG = 'http://www.w3.org/2000/svg';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const pad2 = (value) => String(value).padStart(2, '0');

  const motionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const prefersReducedMotion = () => !!(motionQuery && motionQuery.matches);

  const ui = {
    html: document.documentElement,
    body: document.body,
    header: $('#siteHeader'),
    main: $('#main'),
    footer: $('.site-footer'),
    metaText: $('#metaText'),
    titleGreeting: $('#titleGreeting'),
    heroLede: $('#heroLede'),
    countdownCap: $('#countdownCap'),
    cdDays: $('#cdDays'),
    cdHours: $('#cdHours'),
    cdMinutes: $('#cdMinutes'),
    cdSeconds: $('#cdSeconds'),
    cdSub: $('#cdSub'),
    elapsedWrap: $('#elapsedWrap'),
    elapsedSec: $('#elapsedSec'),
    yearPercent: $('#yearPercent'),
    yearBar: $('#yearBar'),
    previewBtn: $('#previewBtn'),
    previewBtnText: $('#previewBtnText'),
    headerPreviewText: $('#headerPreviewText'),
    heroHint: $('#heroHint'),
    heroOrb: $('#heroOrb'),
    orbTicks: $('#orbTicks'),
    tzLabel: $('#tzLabel'),
    tzLabel2: $('#tzLabel2'),
    srStatus: $('#srStatus'),
    wishForm: $('#wishForm'),
    wishInput: $('#wishInput'),
    wishCount: $('#wishCount'),
    wishMsg: $('#wishMsg'),
    wishWall: $('#wishWall'),
    egg: $('#egg'),
    eggCanvas: $('#fxCanvas'),
    eggConfetti: $('#eggConfetti'),
    eggWish: $('#eggWish'),
    eggTitle: $('#eggTitle'),
    eggDesc: $('#eggDesc'),
    eggSkip: $('#eggSkip'),
    eggStep: $('#eggStep'),
    eggLive: $('#eggLive'),
    eggMsgs: $$('.egg__msg'),
    eggDots: $$('.egg__dots i'),
    previewTriggers: $$('[data-preview]'),
  };

  // 彩蛋期间从 Tab 顺序与辅助技术中暂时隐藏的页面区域
  const pageRegions = [ui.header, ui.main, ui.footer].filter(Boolean);
  let starfieldCtl = null;

  const state = {
    phase: 'upcoming',
    autoTriggered: false,
    celebrating: null,
    userWishes: [],
    lastYearPercent: null,
    lastElapsedSec: null,
    wishMsgTimer: 0,
  };

  /* ======================================================================
     1. 环境星野：缓慢闪烁的星星、漂浮金尘与偶发流星
     ====================================================================== */

  function initStarfield() {
    const canvas = $('#starfield');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let stars = [];
    let dust = [];
    let raf = 0;
    let lastNow = 0;
    let nextShootAt = 0;
    let shoot = null;

    const STAR_COLORS = [
      [246, 241, 231], [246, 241, 231], [246, 241, 231],
      [255, 220, 162], [164, 228, 255],
    ];

    function build() {
      const count = clamp(Math.round((w * h) / 10500), 44, 160);
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: rand(0.35, 1.35),
        base: rand(0.16, 0.58),
        amp: rand(0.08, 0.34),
        speed: rand(0.35, 1.25),
        phase: rand(0, TAU),
        rgb: pick(STAR_COLORS),
        hasCross: Math.random() < 0.12,
      }));

      const dustCount = prefersReducedMotion() ? 0 : clamp(Math.round(count * 0.3), 8, 42);
      dust = Array.from({ length: dustCount }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: rand(0.6, 1.6),
        vx: rand(-0.08, 0.08),
        vy: rand(-0.16, -0.03),
        alpha: rand(0.06, 0.22),
        phase: rand(0, TAU),
        speed: rand(0.4, 0.9),
        warm: Math.random() < 0.65,
      }));
    }

    function draw(t, dt) {
      ctx.clearRect(0, 0, w, h);

      for (const star of stars) {
        const alpha = clamp(star.base + star.amp * Math.sin(t * star.speed + star.phase), 0.05, 0.95);
        ctx.fillStyle = `rgba(${star.rgb[0]}, ${star.rgb[1]}, ${star.rgb[2]}, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, TAU);
        ctx.fill();

        if (star.hasCross && alpha > 0.5) {
          const len = star.r * 4.2;
          ctx.strokeStyle = `rgba(${star.rgb[0]}, ${star.rgb[1]}, ${star.rgb[2]}, ${(alpha * 0.4).toFixed(2)})`;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(star.x - len, star.y);
          ctx.lineTo(star.x + len, star.y);
          ctx.moveTo(star.x, star.y - len);
          ctx.lineTo(star.x, star.y + len);
          ctx.stroke();
        }
      }

      for (const mote of dust) {
        if (dt > 0) {
          mote.x += mote.vx * dt * 60;
          mote.y += mote.vy * dt * 60;
          if (mote.y < -12) {
            mote.y = h + 12;
            mote.x = Math.random() * w;
          }
          if (mote.x < -12) mote.x = w + 12;
          else if (mote.x > w + 12) mote.x = -12;
        }
        const alpha = mote.alpha * (0.58 + 0.42 * Math.sin(t * mote.speed + mote.phase));
        if (alpha <= 0.01) continue;
        ctx.fillStyle = mote.warm
          ? `rgba(255, 214, 150, ${alpha.toFixed(3)})`
          : `rgba(170, 228, 255, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, mote.r, 0, TAU);
        ctx.fill();
      }

      // 偶发流星
      if (!prefersReducedMotion()) {
        if (!shoot && t > nextShootAt) {
          shoot = {
            x: rand(w * 0.12, w * 0.82),
            y: rand(h * 0.06, h * 0.32),
            vx: rand(380, 560),
            vy: rand(140, 240),
            life: 0,
            maxLife: rand(0.55, 0.85),
          };
          nextShootAt = t + rand(7, 14);
        }
        if (shoot) {
          shoot.life += dt;
          shoot.x += shoot.vx * dt;
          shoot.y += shoot.vy * dt;
          const k = 1 - shoot.life / shoot.maxLife;
          if (k <= 0) {
            shoot = null;
          } else {
            const tx = shoot.x - shoot.vx * 0.16;
            const ty = shoot.y - shoot.vy * 0.16;
            const gradient = ctx.createLinearGradient(shoot.x, shoot.y, tx, ty);
            gradient.addColorStop(0, `rgba(255, 248, 232, ${(0.85 * k).toFixed(3)})`);
            gradient.addColorStop(1, 'rgba(255, 248, 232, 0)');
            ctx.strokeStyle = gradient;
            ctx.lineWidth = 1.4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(shoot.x, shoot.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
        }
      }
    }

    function loop(now) {
      raf = 0;
      if (document.hidden || prefersReducedMotion()) return;
      const dt = lastNow ? Math.min(0.05, Math.max(0, (now - lastNow) / 1000)) : 0;
      lastNow = now;
      draw(now / 1000, dt);
      raf = window.requestAnimationFrame(loop);
    }

    function start() {
      if (raf || document.hidden || prefersReducedMotion()) return;
      lastNow = 0;
      raf = window.requestAnimationFrame(loop);
    }

    function stop() {
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, window.innerWidth);
      h = Math.max(1, window.innerHeight);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
      nextShootAt = performance.now() / 1000 + rand(4, 8);
      shoot = null;

      if (prefersReducedMotion()) {
        stop();
        draw(0, 0);
      } else {
        if (!raf) {
          lastNow = 0;
          raf = window.requestAnimationFrame(loop);
        }
      }
    }

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 140);
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) start();
    });

    if (motionQuery) {
      const onMotionChange = () => {
        stop();
        resize();
      };
      if (typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', onMotionChange);
      } else if (typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(onMotionChange);
      }
    }

    resize();

    // 彩蛋期间暂停星野绘制，让遮罩层的背景模糊只需处理静止画面
    return { pause: stop, resume: start };
  }

  /* ======================================================================
     2. 烟花引擎：Canvas 2D 火箭升空 + 爆裂星火 + 拖尾余烬
     ====================================================================== */

  function createFireworks(canvas) {
    const noop = { start() {}, stop() {} };
    if (!canvas) return noop;
    const ctx = canvas.getContext('2d');
    if (!ctx) return noop;

    const PALETTE = [
      [255, 196, 100], // 鎏金
      [255, 154, 82],  // 琥珀
      [255, 110, 98],  // 珊瑚红
      [255, 132, 188], // 玫瑰
      [108, 220, 255], // 冰蓝
      [176, 146, 255], // 丁香紫
      [255, 242, 214], // 象牙白
      [96, 176, 255],  // 星蓝
    ];
    const IVORY = [255, 246, 228];
    const TRAIL_RGB = [255, 222, 166];

    let w = 0;
    let h = 0;
    let dpr = 1;
    let compact = false;
    let raf = 0;
    let running = false;
    let lastNow = 0;
    let startAt = 0;
    let plan = [];
    let planIndex = 0;
    let rockets = [];
    let sparks = [];
    let flashes = [];

    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width || window.innerWidth);
      h = Math.max(1, rect.height || window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      compact = w < 640;
    }

    function buildPlan(duration) {
      // 疏密有致的发射时刻表：3.2s 与 6.5s 两个文案切换点安排齐射
      const seed = [140, 720, 1240, 1900, 2560, 3250, 3860, 4520, 5220, 5860, 6500, 7180, 7860, 8400];
      const bigMoments = new Set([140, 3250, 6500]);
      plan = seed
        .filter((time) => time <= duration - 1300)
        .map((time, index) => ({
          time,
          big: bigMoments.has(time),
          count: bigMoments.has(time) ? (compact ? 2 : 3) : (compact ? (index % 3 === 0 ? 2 : 1) : (index % 2 === 0 ? 2 : 1)),
        }));
    }

    function addTrail(rocket, count) {
      if (sparks.length > (compact ? 1100 : 1900)) return;
      for (let i = 0; i < count; i++) {
        const life = rand(0.08, 0.2);
        const x = rocket.x + rand(-1.4, 1.4);
        const y = rocket.y + rand(0, 3.2);
        sparks.push({
          x, y, px: x, py: y,
          vx: rand(-14, 14),
          vy: rand(8, 30),
          life,
          maxLife: life,
          r: 255,
          g: Math.round(rand(208, 234)),
          b: Math.round(rand(140, 178)),
          size: rand(0.6, 1.25),
          gravity: 22,
          drag: 0.94,
          twinkle: false,
          twinkleSpeed: 0,
          twinklePhase: 0,
        });
      }
    }

    function launchRocket(big) {
      if (rockets.length >= (compact ? 6 : 10)) return;

      const flight = rand(0.72, 1.02) * (big ? 0.94 : 1);
      const targetX = rand(w * 0.12, w * 0.88);
      const targetY = rand(h * 0.15, h * 0.43) * (compact ? 1.04 : 1);
      const startX = clamp(targetX + rand(-w * 0.055, w * 0.055), w * 0.06, w * 0.94);
      const startY = h + 14;
      const gravity = 92;

      const mainIndex = Math.floor(Math.random() * PALETTE.length);
      let secondaryIndex = Math.floor(Math.random() * PALETTE.length);
      if (secondaryIndex === mainIndex) secondaryIndex = (secondaryIndex + 2) % PALETTE.length;

      rockets.push({
        x: startX,
        y: startY,
        px: startX,
        py: startY,
        vx: (targetX - startX) / flight,
        vy: (targetY - startY) / flight - 0.5 * gravity * flight,
        gravity,
        elapsed: 0,
        flight,
        targetY,
        color: PALETTE[mainIndex],
        secondary: Math.random() < 0.58 ? PALETTE[secondaryIndex] : null,
        big: !!big,
      });
    }

    function explode(rocket) {
      const maxSparks = compact ? 1300 : 2200;
      const baseSpeed = clamp(Math.min(w, h) * 0.42, 190, 400) * (rocket.big ? 1.12 : 1);
      const wanted = compact
        ? (rocket.big ? 92 : 68)
        : (rocket.big ? 140 : 108);
      const count = Math.min(wanted, Math.max(0, maxSparks - sparks.length));
      if (count <= 0) return;

      const color = rocket.color;
      const secondary = rocket.secondary;

      flashes.push({
        x: rocket.x,
        y: rocket.y,
        life: 0.4,
        maxLife: 0.4,
        radius: baseSpeed * 1.95,
        rgb: color,
      });

      for (let i = 0; i < count; i++) {
        const angle = (i / count) * TAU + rand(-0.045, 0.045);
        const roll = Math.random();
        let speedFactor;
        let rgb;
        let size;
        let life;
        let twinkle = false;
        let gravity = rand(72, 112);
        let drag = rand(0.963, 0.973);

        if (roll < 0.14) {
          // 花蕊：速度慢、亮度高
          speedFactor = rand(0.12, 0.36);
          rgb = IVORY;
          size = rand(1.7, 2.5);
          life = rand(0.72, 1.12);
          twinkle = Math.random() < 0.55;
        } else if (roll < 0.86) {
          // 主爆裂环
          speedFactor = rand(0.58, 1);
          rgb = Math.random() < 0.17 ? IVORY : color;
          size = rand(1.15, 2.05);
          life = rand(1.02, 1.72);
          twinkle = Math.random() < 0.2;
        } else {
          // 次色外圈与闪烁碎金
          speedFactor = rand(0.3, 0.6);
          rgb = secondary || IVORY;
          size = rand(1.0, 1.75);
          life = rand(1.12, 1.9);
          twinkle = true;
          gravity = rand(58, 88);
          drag = rand(0.956, 0.968);
        }

        const speed = baseSpeed * speedFactor * rand(0.92, 1.07);
        const tSpeed = rand(8.5, 16);

        sparks.push({
          x: rocket.x + Math.cos(angle) * 2,
          y: rocket.y + Math.sin(angle) * 2,
          px: rocket.x,
          py: rocket.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life,
          maxLife: life,
          r: rgb[0],
          g: rgb[1],
          b: rgb[2],
          size,
          gravity,
          drag,
          twinkle,
          twinkleSpeed: tSpeed,
          twinklePhase: rand(0, TAU),
        });
      }
    }

    function frame(now) {
      if (!running) return;
      raf = 0;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const frameScale = dt * 60;
      const elapsed = now - startAt;

      // 按时间表发射；若标签页曾被挂起，跳过已经过期的齐射，避免回前台时瞬间爆量
      while (planIndex < plan.length && elapsed >= plan[planIndex].time) {
        const item = plan[planIndex++];
        if (elapsed - item.time > 450) continue;
        for (let i = 0; i < item.count; i++) launchRocket(item.big);
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const rocket = rockets[i];
        rocket.elapsed += dt;
        rocket.px = rocket.x;
        rocket.py = rocket.y;
        rocket.x += rocket.vx * dt;
        rocket.y += rocket.vy * dt;
        rocket.vy += rocket.gravity * dt;

        if (Math.random() < 0.9) addTrail(rocket, compact ? 1 : 2);

        if (rocket.elapsed >= rocket.flight || rocket.y <= rocket.targetY) {
          explode(rocket);
          rockets.splice(i, 1);
        } else if (rocket.x < -70 || rocket.x > w + 70 || rocket.y < -90) {
          rockets.splice(i, 1);
        }
      }

      let alive = 0;
      for (let i = 0; i < sparks.length; i++) {
        const spark = sparks[i];
        if (spark.life <= 0) continue;

        spark.px = spark.x;
        spark.py = spark.y;
        spark.life -= dt;

        const damp = Math.pow(spark.drag, frameScale);
        spark.vx *= damp;
        spark.vy = spark.vy * damp + spark.gravity * dt;
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;

        if (spark.life > 0 && spark.x > -48 && spark.x < w + 48 && spark.y < h + 48) {
          sparks[alive++] = spark;
        }
      }
      sparks.length = alive;

      for (let i = flashes.length - 1; i >= 0; i--) {
        flashes[i].life -= dt;
        if (flashes[i].life <= 0) flashes.splice(i, 1);
      }

      // 以 destination-out 逐帧擦除旧画面，形成自然拖尾
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.4, 0.13 * frameScale).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = 'lighter';

      for (const flash of flashes) {
        const k = clamp(flash.life / flash.maxLife, 0, 1);
        const radius = flash.radius * (1.16 - 0.3 * k);
        const gradient = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius);
        gradient.addColorStop(0, `rgba(${flash.rgb[0]}, ${flash.rgb[1]}, ${flash.rgb[2]}, ${(0.34 * k).toFixed(3)})`);
        gradient.addColorStop(0.45, `rgba(${flash.rgb[0]}, ${flash.rgb[1]}, ${flash.rgb[2]}, ${(0.11 * k).toFixed(3)})`);
        gradient.addColorStop(1, `rgba(${flash.rgb[0]}, ${flash.rgb[1]}, ${flash.rgb[2]}, 0)`);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(flash.x, flash.y, radius, 0, TAU);
        ctx.fill();
      }

      for (const spark of sparks) {
        const lifeK = clamp(spark.life / spark.maxLife, 0, 1);
        let alpha = Math.min(1, lifeK * 1.85);
        if (spark.twinkle) {
          alpha *= 0.42 + 0.58 * Math.abs(Math.sin(spark.life * spark.twinkleSpeed + spark.twinklePhase));
        }
        alpha *= 0.92;
        if (alpha <= 0.018) continue;

        const width = spark.size * (0.55 + 0.45 * lifeK);
        ctx.strokeStyle = `rgba(${spark.r}, ${spark.g}, ${spark.b}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(spark.px, spark.py);
        ctx.lineTo(spark.x + 0.01, spark.y + 0.01);
        ctx.stroke();

        if (spark.size > 1.65) {
          ctx.fillStyle = `rgba(255, 250, 240, ${(alpha * 0.75).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(spark.x, spark.y, width * 0.5, 0, TAU);
          ctx.fill();
        }
      }

      // 升空中的火箭本体
      for (const rocket of rockets) {
        ctx.strokeStyle = 'rgba(255, 240, 210, 0.88)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rocket.px, rocket.py);
        ctx.lineTo(rocket.x, rocket.y);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 251, 240, 0.96)';
        ctx.beginPath();
        ctx.arc(rocket.x, rocket.y, 2.1, 0, TAU);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';

      if (elapsed > 16000) {
        stop();
        return;
      }
      raf = window.requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      rockets = [];
      sparks = [];
      flashes = [];
      plan = [];
      planIndex = 0;
      ctx.globalCompositeOperation = 'source-over';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function start(options = {}) {
      stop();
      if (prefersReducedMotion()) return;
      resizeCanvas();
      buildPlan(options.duration || EGG_TIMING.fireworksDuration);
      startAt = performance.now();
      lastNow = startAt;
      running = true;
      raf = window.requestAnimationFrame(frame);
    }

    window.addEventListener('resize', () => {
      if (!running) return;
      resizeCanvas();
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (!running) return;
      if (document.hidden) {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      } else if (!raf) {
        lastNow = performance.now();
        raf = window.requestAnimationFrame(frame);
      }
    });

    return { start, stop };
  }

  const fireworks = createFireworks(ui.eggCanvas);

  /* ======================================================================
     3. 时区、倒计时与阶段切换
     ====================================================================== */

  function getTimezoneLabel() {
    const offsetMin = -new Date().getTimezoneOffset();
    const sign = offsetMin >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMin);
    const hours = Math.floor(abs / 60);
    const minutes = abs % 60;
    const offset = `UTC${sign}${hours}${minutes ? ':' + pad2(minutes) : ''}`;

    let zone = '';
    try {
      zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (error) {
      zone = '';
    }

    if (offsetMin === 480 && (!zone || /Shanghai|Chongqing|Harbin|Urumqi|Beijing/i.test(zone))) {
      return '北京时间 UTC+8';
    }

    const city = zone ? zone.split('/').pop().replace(/_/g, ' ') : '';
    return city ? `${city} · ${offset}` : `本地时间 ${offset}`;
  }

  function setTimezoneLabels() {
    const label = getTimezoneLabel();
    if (ui.tzLabel) ui.tzLabel.textContent = label;
    if (ui.tzLabel2) ui.tzLabel2.textContent = label;
  }

  function setCountdownUnit(node, value, allowFlip) {
    if (!node) return;
    const text = pad2(value);
    if (node.textContent === text) return;
    node.textContent = text;
    if (allowFlip && !prefersReducedMotion()) {
      node.classList.remove('is-flip');
      void node.offsetWidth;
      node.classList.add('is-flip');
    }
  }

  function renderCountdown(diffMs, allowFlip) {
    // 向上取整：只有真正到达 00:00:00.000 才显示 0，避免提前一秒归零
    const totalSec = Math.max(0, Math.ceil(diffMs / 1000));
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;

    setCountdownUnit(ui.cdDays, days, allowFlip);
    setCountdownUnit(ui.cdHours, hours, allowFlip);
    setCountdownUnit(ui.cdMinutes, minutes, allowFlip);
    setCountdownUnit(ui.cdSeconds, seconds, allowFlip);
  }

  function updateYearProgress(now) {
    const ratio = clamp((now - YEAR_START_MS) / YEAR_SPAN_MS, 0, 1);
    const percent = (ratio * 100).toFixed(2);
    if (percent === state.lastYearPercent) return;
    state.lastYearPercent = percent;
    if (ui.yearPercent) ui.yearPercent.textContent = `${percent}%`;
    if (ui.yearBar) ui.yearBar.style.width = `${percent}%`;
  }

  function updateElapsed(now) {
    const seconds = Math.max(0, Math.floor((now - TARGET_MS) / 1000));
    if (seconds === state.lastElapsedSec) return;
    state.lastElapsedSec = seconds;
    if (ui.elapsedSec) ui.elapsedSec.textContent = seconds.toLocaleString('zh-CN');
  }

  function applyPhase(phase, options = {}) {
    const copy = PHASE_COPY[phase];
    if (!copy) return;
    state.phase = phase;
    ui.body.dataset.phase = phase;

    if (ui.metaText) ui.metaText.textContent = copy.meta;
    if (ui.titleGreeting) ui.titleGreeting.textContent = copy.greeting;
    if (ui.heroLede) ui.heroLede.innerHTML = copy.lede;
    if (ui.countdownCap) ui.countdownCap.textContent = copy.cap;
    if (ui.cdSub) ui.cdSub.textContent = copy.sub;
    if (ui.heroHint) ui.heroHint.innerHTML = copy.hint;
    if (ui.previewBtnText) ui.previewBtnText.textContent = copy.preview;
    if (ui.headerPreviewText) ui.headerPreviewText.textContent = copy.headerPreview;
    ui.previewTriggers.forEach((button) => button.setAttribute('aria-label', copy.preview));

    if (ui.elapsedWrap) ui.elapsedWrap.hidden = phase !== 'afterglow';
    state.lastElapsedSec = null;
    if (phase === 'afterglow') {
      updateElapsed(Date.now());
    }

    if (options.announce !== false && ui.srStatus) {
      ui.srStatus.textContent = phase === 'afterglow'
        ? '零点已到。2027，新年快乐。'
        : '';
    }
  }

  /**
   * 倒计时核心：每 250ms 重新用 Date.now() 计算，而不是自减，因此：
   * - 不累计漂移；
   * - 标签页被挂起后回到前台会立即校准；
   * - 是否归零只取决于真实时间差。
   * 另外在初始化时用一次性 setTimeout 精确命中零点（±十几毫秒），
   * 让零点彩蛋不依赖 250ms 轮询的相位；轮询始终作为兜底。
   */
  let midnightTimer = 0;

  function scheduleMidnightTick() {
    window.clearTimeout(midnightTimer);
    midnightTimer = 0;
    const delay = TARGET_MS - Date.now();
    // 仅处理 32 位计时器范围内的目标；更远时由轮询负责
    if (delay > 0 && delay < 2147483647) {
      midnightTimer = window.setTimeout(() => {
        midnightTimer = 0;
        tick();
      }, delay + 12);
    }
  }

  function tick() {
    const now = Date.now();
    const diff = TARGET_MS - now;
    updateYearProgress(now);

    // 尚未到零点
    if (diff > 0) {
      // 极端情况：系统时间被往回调，从“已跨年”恢复为倒计时
      if (state.phase === 'afterglow') {
        state.autoTriggered = false;
        applyPhase('upcoming', { announce: false });
        scheduleMidnightTick();
      }
      renderCountdown(diff, state.phase === 'upcoming');
      return;
    }

    // 已到零点：倒计时锁定全 0
    renderCountdown(0, false);

    if (state.phase !== 'afterglow') {
      // 首次跨过零点：autoTriggered 保证自动彩蛋只触发一次
      const shouldCelebrate = !state.celebrating && !state.autoTriggered && (-diff <= AUTO_WINDOW_MS);
      state.autoTriggered = true;
      applyPhase('afterglow', { announce: !shouldCelebrate && !state.celebrating });
      if (shouldCelebrate) startCelebration('auto');
      return;
    }

    updateElapsed(now);
  }

  /* ======================================================================
     4. 心愿星河：提交、校验、本地存储与心愿墙渲染
     ====================================================================== */

  function toChars(text) {
    return Array.from(text);
  }

  function normalizeWishInput(value) {
    const singleLine = String(value || '').replace(/[\r\n]+/g, ' ');
    return toChars(singleLine).slice(0, MAX_WISH_LEN).join('');
  }

  function cleanWish(value) {
    return toChars(String(value || '').replace(/\s+/g, ' ').trim()).slice(0, MAX_WISH_LEN).join('');
  }

  function loadWishes() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item) => item && typeof item.text === 'string' && cleanWish(item.text))
        .map((item, index) => ({
          id: typeof item.id === 'string' && item.id ? item.id : `saved-${index}-${Date.now()}`,
          text: cleanWish(item.text),
          ts: Number(item.ts) || Date.now(),
        }))
        .slice(0, MAX_USER_WISHES);
    } catch (error) {
      return [];
    }
  }

  function saveWishes() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.userWishes));
      return true;
    } catch (error) {
      return false;
    }
  }

  function formatCardDate(ts) {
    const date = new Date(ts);
    if (Number.isNaN(date.getTime())) return '12.31';
    return `${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
  }

  function getFeaturedWish() {
    return state.userWishes.length ? state.userWishes[0].text : DEFAULT_WISH;
  }

  function buildWishCard(wish, index, highlightId) {
    const card = document.createElement('article');
    card.className = 'wish-card';
    if (wish.mine) card.classList.add('wish-card--mine');
    if (highlightId && wish.id === highlightId) card.classList.add('is-new');

    card.innerHTML = [
      '<div class="wish-card__top">',
      '<span class="wish-card__no"></span>',
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.2c.45 5.3 3.3 8.15 9.4 9.3-6.1 1.15-8.95 4-9.4 9.3-.45-5.3-3.3-8.15-9.4-9.3 6.1-1.15 8.95-4 9.4-9.3Z" fill="currentColor"/></svg>',
      '</div>',
      '<p class="wish-card__text"></p>',
      '<div class="wish-card__foot">',
      '<span class="wish-card__who"><span class="wish-card__avatar"></span><span class="wish-card__name"></span></span>',
      '<span class="wish-card__date"></span>',
      '</div>',
    ].join('');

    $('.wish-card__no', card).textContent = `N° ${pad2(index + 1)}`;
    $('.wish-card__text', card).textContent = wish.text;
    $('.wish-card__avatar', card).textContent = wish.initial;
    $('.wish-card__name', card).textContent = wish.name;

    const dateNode = $('.wish-card__date', card);
    if (wish.mine) {
      dateNode.className = 'wish-card__tag';
      dateNode.textContent = '你的心愿';
    } else {
      dateNode.textContent = wish.date;
    }

    return card;
  }

  function renderWishes(highlightId) {
    if (!ui.wishWall) return;

    const mine = state.userWishes.map((wish) => ({
      id: wish.id,
      text: wish.text,
      mine: true,
      name: '你',
      initial: '你',
      date: formatCardDate(wish.ts),
    }));
    const seeds = SEED_WISHES.map((wish, index) => ({
      id: `seed-${index}`,
      text: wish.text,
      mine: false,
      name: wish.name,
      initial: wish.initial,
      date: wish.date,
    }));

    const cards = mine.concat(seeds).slice(0, MAX_WALL_CARDS);
    const fragment = document.createDocumentFragment();
    cards.forEach((wish, index) => fragment.appendChild(buildWishCard(wish, index, highlightId)));
    ui.wishWall.replaceChildren(fragment);

    if (highlightId) {
      const fresh = $('.wish-card.is-new', ui.wishWall);
      if (fresh) {
        window.setTimeout(() => fresh.classList.remove('is-new'), 3000);
      }
    }
  }

  function updateWishCount() {
    if (!ui.wishInput || !ui.wishCount) return;
    const length = toChars(ui.wishInput.value).length;
    ui.wishCount.textContent = String(length);
    const wrap = ui.wishCount.parentElement;
    if (wrap) wrap.classList.toggle('is-near', length >= MAX_WISH_LEN - 6);
  }

  function showWishMessage(text, type) {
    if (!ui.wishMsg) return;
    window.clearTimeout(state.wishMsgTimer);
    ui.wishMsg.classList.remove('is-show', 'is-error');
    if (type === 'error') ui.wishMsg.classList.add('is-error');
    ui.wishMsg.textContent = '';
    // 下一帧写入，确保连续提交相同文案时也能被读屏重新播报
    window.requestAnimationFrame(() => {
      ui.wishMsg.textContent = text;
      ui.wishMsg.classList.add('is-show');
    });
    state.wishMsgTimer = window.setTimeout(() => {
      ui.wishMsg.classList.remove('is-show');
    }, 5200);
  }

  function initWishes() {
    if (!ui.wishForm || !ui.wishInput || !ui.wishWall) return;

    state.userWishes = loadWishes();
    renderWishes();
    updateWishCount();

    ui.wishInput.addEventListener('input', () => {
      const normalized = normalizeWishInput(ui.wishInput.value);
      if (normalized !== ui.wishInput.value) {
        ui.wishInput.value = normalized;
      }
      updateWishCount();
      ui.wishInput.classList.remove('is-shake');
    });

    ui.wishInput.addEventListener('keydown', (event) => {
      // 回车直接挂上心愿；Shift+Enter 留给输入法/换行场景
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        ui.wishForm.requestSubmit();
      }
    });

    $$('.chip', ui.wishForm).forEach((chip) => {
      chip.addEventListener('click', () => {
        const wish = chip.getAttribute('data-wish') || '';
        ui.wishInput.value = normalizeWishInput(wish);
        updateWishCount();
        ui.wishInput.classList.remove('is-shake');
        ui.wishInput.focus({ preventScroll: true });
      });
    });

    ui.wishForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = cleanWish(ui.wishInput.value);

      if (!text) {
        showWishMessage('先写下一句心愿，再挂上夜空。', 'error');
        ui.wishInput.classList.remove('is-shake');
        void ui.wishInput.offsetWidth;
        ui.wishInput.classList.add('is-shake');
        ui.wishInput.focus({ preventScroll: true });
        return;
      }

      const now = Date.now();
      const item = {
        id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        ts: now,
      };

      state.userWishes.unshift(item);
      if (state.userWishes.length > MAX_USER_WISHES) {
        state.userWishes.length = MAX_USER_WISHES;
      }
      const saved = saveWishes();

      ui.wishInput.value = '';
      updateWishCount();
      renderWishes(item.id);
      showWishMessage(
        saved
          ? '心愿已挂上夜空。零点时，它会被星光朗读。'
          : '心愿已挂上夜空（本机存储不可用，仅本次访问有效）。',
        'success'
      );
    });
  }

  /* ======================================================================
     5. 零点彩蛋：状态机、三段文案、彩带与收尾
     ====================================================================== */

  const EGG_LIVE_TEXT = {
    1: '零点已到，新年快乐，2027。旧岁千般皆如意，新年万事定称心。',
    2: '', // 运行时拼接心愿
    3: '隐藏签，第 2027 号：去成为风，而不是等风的人。仅在今夜零点出现，请收好这枚上上签。',
  };

  function setEggStep(step) {
    const index = clamp(step, 1, 3);
    ui.egg.dataset.step = String(index);

    ui.eggMsgs.forEach((message) => {
      const active = Number(message.dataset.msg) === index;
      message.classList.toggle('is-active', active);
      message.setAttribute('aria-hidden', active ? 'false' : 'true');
    });

    ui.eggDots.forEach((dot, i) => dot.classList.toggle('is-on', i < index));
    if (ui.eggStep) ui.eggStep.textContent = `${pad2(index)} / 03`;

    if (ui.eggLive) {
      ui.eggLive.textContent = index === 2
        ? `你的心愿，正被星光朗读：${ui.eggWish ? ui.eggWish.textContent : DEFAULT_WISH}`
        : EGG_LIVE_TEXT[index];
    }
  }

  function buildConfetti() {
    if (!ui.eggConfetti) return;
    ui.eggConfetti.replaceChildren();
    if (prefersReducedMotion()) return;

    const colors = ['#ffe3ad', '#f6c978', '#ff9a7d', '#8be4ff', '#fff7e8', '#ffb3c8', '#f0a95e'];
    const count = window.innerWidth < 640 ? 26 : 44;
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < count; i++) {
      const piece = document.createElement('i');
      piece.className = 'confetti-piece';
      const size = rand(5, 11);
      piece.style.setProperty('--x', `${rand(0, 100).toFixed(2)}vw`);
      piece.style.setProperty('--w', `${size.toFixed(1)}px`);
      piece.style.setProperty('--h', `${(size * (Math.random() < 0.32 ? 1 : rand(1.4, 2.3))).toFixed(1)}px`);
      piece.style.setProperty('--c', colors[i % colors.length]);
      piece.style.setProperty('--dx', `${rand(-90, 90).toFixed(0)}px`);
      piece.style.setProperty('--rot', `${rand(-520, 520).toFixed(0)}deg`);
      piece.style.setProperty('--flip', `${rand(360, 1080).toFixed(0)}deg`);
      piece.style.setProperty('--dur', `${rand(3.8, 6.4).toFixed(2)}s`);
      piece.style.setProperty('--delay', `${rand(0, 4.8).toFixed(2)}s`);
      piece.style.setProperty('--r', Math.random() < 0.24 ? '50%' : '1px');
      fragment.appendChild(piece);
    }

    ui.eggConfetti.appendChild(fragment);
  }

  function clearSessionTimers(session) {
    session.timers.forEach((id) => window.clearTimeout(id));
    session.timers = [];
    if (session.openFrame) {
      window.cancelAnimationFrame(session.openFrame);
      session.openFrame = 0;
    }
  }

  function setRegionsInert(inert) {
    pageRegions.forEach((region) => {
      if (inert) {
        region.setAttribute('inert', '');
      } else {
        region.removeAttribute('inert');
      }
    });
  }

  function startCelebration(mode) {
    if (state.celebrating) return;

    const egg = ui.egg;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const session = {
      mode,
      timers: [],
      fading: false,
      skipped: false,
      openFrame: 0,
      previousFocus,
    };
    state.celebrating = session;

    // 1) 准备内容
    if (ui.eggWish) ui.eggWish.textContent = getFeaturedWish();
    setEggStep(1);
    buildConfetti();

    // 2) 显示遮罩（先移除 hidden，再在下一帧加 is-active，保证入场过渡与年份动画每次重播）
    egg.classList.remove('is-active', 'is-leaving', 'is-skipping');
    egg.hidden = false;
    egg.setAttribute('aria-hidden', 'false');
    egg.dataset.celebration = mode;
    void egg.offsetWidth;

    ui.html.classList.add('is-locked');
    ui.body.classList.add('is-celebrating');
    ui.body.dataset.celebration = mode;
    setRegionsInert(true);
    if (starfieldCtl) starfieldCtl.pause();

    session.openFrame = window.requestAnimationFrame(() => {
      session.openFrame = 0;
      if (state.celebrating !== session) return;
      egg.classList.add('is-active');
    });

    // 3) 焦点移入弹层（Esc / Tab 处理见全局 keydown）
    session.timers.push(window.setTimeout(() => {
      if (state.celebrating === session) ui.eggSkip.focus({ preventScroll: true });
    }, 120));

    // 4) 三段文案时间线
    session.timers.push(window.setTimeout(() => {
      if (state.celebrating === session && !session.fading) setEggStep(2);
    }, EGG_TIMING.step2));

    session.timers.push(window.setTimeout(() => {
      if (state.celebrating === session && !session.fading) setEggStep(3);
    }, EGG_TIMING.step3));

    session.timers.push(window.setTimeout(() => {
      if (state.celebrating === session) beginEggFade(session, false);
    }, EGG_TIMING.fadeStart));

    // 5) 烟花（减弱动态模式下引擎会直接返回，不绘制）
    fireworks.start({ duration: EGG_TIMING.fireworksDuration });
  }

  function beginEggFade(session, skipped) {
    if (state.celebrating !== session || session.fading) return;
    session.fading = true;
    session.skipped = !!skipped;

    // 淡出期间不再切换文案
    clearSessionTimers(session);

    const egg = ui.egg;
    egg.classList.add('is-leaving');
    if (skipped) egg.classList.add('is-skipping');

    const reduced = prefersReducedMotion();
    const fadeMs = skipped
      ? EGG_TIMING.skipMs
      : (reduced ? EGG_TIMING.reducedFadeMs : EGG_TIMING.fadeMs);

    session.timers.push(window.setTimeout(() => finishCelebration(session), fadeMs));
  }

  function skipCelebration() {
    const session = state.celebrating;
    if (!session || session.fading) return;
    beginEggFade(session, true);
  }

  function finishCelebration(session) {
    if (state.celebrating !== session) return;
    clearSessionTimers(session);
    fireworks.stop();

    const egg = ui.egg;
    egg.classList.remove('is-active', 'is-leaving', 'is-skipping');
    egg.hidden = true;
    egg.setAttribute('aria-hidden', 'true');
    delete egg.dataset.step;
    delete egg.dataset.celebration;
    if (ui.eggConfetti) ui.eggConfetti.replaceChildren();

    ui.html.classList.remove('is-locked');
    ui.body.classList.remove('is-celebrating');
    delete ui.body.dataset.celebration;
    setRegionsInert(false);
    if (starfieldCtl) starfieldCtl.resume();

    state.celebrating = null;

    if (session.mode === 'auto' && ui.srStatus) {
      ui.srStatus.textContent = '零点仪式结束。已进入 2027 年，新年快乐。';
    }

    // 焦点归还：优先回到触发按钮；零点自动触发时回到“回看零点烟花”
    const previous = session.previousFocus;
    const canRestore = previous
      && previous !== document.body
      && previous !== document.documentElement
      && document.contains(previous);
    const focusTarget = canRestore ? previous : ui.previewBtn;
    if (focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus({ preventScroll: true });
    }

    // 若彩排期间恰好跨过零点，这里让 tick 完成一次状态校准
    tick();
  }

  function initCelebrationControls() {
    ui.previewTriggers.forEach((button) => {
      button.addEventListener('click', () => {
        const mode = state.phase === 'afterglow' ? 'replay' : 'preview';
        startCelebration(mode);
      });
    });

    if (ui.eggSkip) {
      ui.eggSkip.addEventListener('click', skipCelebration);
    }

    document.addEventListener('keydown', (event) => {
      if (!state.celebrating) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        skipCelebration();
        return;
      }

      if (event.key === 'Tab') {
        // 弹层内唯一可操作控件是“跳过仪式”，把焦点锁在弹层里
        event.preventDefault();
        if (ui.eggSkip) ui.eggSkip.focus({ preventScroll: true });
      }
    });
  }

  /* ======================================================================
     6. 主视觉细节与初始化
     ====================================================================== */

  function buildOrbTicks() {
    if (!ui.orbTicks) return;
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 72; i++) {
      const isLong = i % 6 === 0;
      const line = document.createElementNS(NS_SVG, 'line');
      line.setAttribute('x1', '260');
      line.setAttribute('x2', '260');
      line.setAttribute('y1', isLong ? '12' : '18');
      line.setAttribute('y2', isLong ? '28' : '26');
      line.setAttribute('transform', `rotate(${i * 5} 260 260)`);
      if (isLong) line.setAttribute('class', 'is-long');
      fragment.appendChild(line);
    }
    ui.orbTicks.appendChild(fragment);
  }

  function initOrbParallax() {
    const hero = $('.hero');
    const orb = ui.heroOrb;
    if (!hero || !orb) return;

    let frame = 0;
    let nextX = 0;
    let nextY = 0;

    hero.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch' || prefersReducedMotion()) return;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      nextX = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      nextY = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        orb.style.setProperty('--px', nextX.toFixed(3));
        orb.style.setProperty('--py', nextY.toFixed(3));
      });
    }, { passive: true });

    hero.addEventListener('pointerleave', () => {
      orb.style.setProperty('--px', '0');
      orb.style.setProperty('--py', '0');
    });
  }

  function initHeaderState() {
    if (!ui.header) return;
    const update = () => ui.header.classList.toggle('is-scrolled', window.scrollY > 24);
    window.addEventListener('scroll', update, { passive: true });
    update();
  }

  function init() {
    setTimezoneLabels();
    buildOrbTicks();
    initHeaderState();
    starfieldCtl = initStarfield();
    initOrbParallax();
    initWishes();
    initCelebrationControls();

    // 初始化文案与倒计时
    applyPhase('upcoming', { announce: false });
    tick();
    scheduleMidnightTick();
    window.setInterval(tick, TICK_MS);

    // 从后台切回 / 浏览器往返缓存恢复时立即校准
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });
    window.addEventListener('pageshow', tick);
    window.addEventListener('focus', tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
