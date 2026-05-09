/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

// Game Constants
const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 1200;
const PLAYER_SIZE = 80;
const PLATFORM_WIDTH = 120;
const PLATFORM_HEIGHT = 20;
const GRAVITY = 0.8;
const JUMP_FORCE = -24;
const PLAYER_SPEED = 10;
const INITIAL_PLATFORM_COUNT = 8;
const MOON_JUMP_FORCE = -32;

type PlatformType = 'NORMAL' | 'MOVING' | 'BREAKING' | 'MOON' | 'SATELLITE';
type CollectibleType = 'SIGMA_BOOST' | 'CRINGE_ALARM';

interface Platform {
  x: number;
  y: number;
  anchorX: number; // For horizontal oscillations
  anchorY: number; // For vertical oscillations
  width: number;
  height: number;
  type: PlatformType;
  vx: number;
  vy: number; // For diagonal movement
  isBroken: boolean;
  vehicleKey: string;
  rotation: number;
  baseRotation: number; // For shaky motion
}

interface Collectible {
  x: number;
  y: number;
  type: CollectibleType;
  width: number;
  height: number;
  isCollected: boolean;
}

// Background Stage Constants
const BG_STAGES = [
  { threshold: 0, top: [10, 10, 26], bottom: [20, 20, 40], clouds: 0, stars: 0, fog: 0.4, buildings: 1, nebula: 0, particles: 0, dust: 0.6 },
  { threshold: 1000, top: [78, 137, 174], bottom: [135, 206, 235], clouds: 0.4, stars: 0, fog: 0, buildings: 0, nebula: 0, particles: 0, dust: 0 },
  { threshold: 3000, top: [20, 20, 60], bottom: [10, 10, 30], clouds: 0.1, stars: 0.2, fog: 0, buildings: 0, nebula: 0, particles: 0.2, dust: 0 },
  { threshold: 5000, top: [5, 5, 15], bottom: [0, 0, 0], clouds: 0, stars: 0.6, fog: 0, buildings: 0, nebula: 0, particles: 0.5, dust: 0 },
  { threshold: 8000, top: [0, 0, 0], bottom: [0, 0, 0], clouds: 0, stars: 1.0, fog: 0, buildings: 0, nebula: 1, particles: 0.8, dust: 0 },
];

export default function App() {
  // Detect touch-capable (mobile) devices for performance scaling
  const isMobile = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gameState, setGameState] = useState<'START' | 'PLAYING' | 'GAMEOVER'>('START');
  const [auraPoints, setAuraPoints] = useState(0);
  const [highAura, setHighAura] = useState(0);
  const [imagesLoaded, setImagesLoaded] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);
  const bgMusicRef = useRef<HTMLAudioElement | null>(null);

  // Game variables stored in refs to avoid re-renders during the game loop
  const playerRef = useRef({
    x: CANVAS_WIDTH / 2 - PLAYER_SIZE / 2,
    y: CANVAS_HEIGHT - 100,
    vx: 0,
    vy: 0,
    isStunned: false,
    isBoosting: false,
    squash: 1,
    motionBlur: 0,
  });

  const platformsRef = useRef<Platform[]>([]);
  const collectiblesRef = useRef<Collectible[]>([]);
  const keysRef = useRef<{ [key: string]: boolean }>({});
  // Unified directional movement flags — set by keyboard AND touch buttons
  const moveRef = useRef({ left: false, right: false });
  const cameraYRef = useRef(0);
  const maxScoreRef = useRef(0);
  const imagesRef = useRef<{ [key: string]: HTMLImageElement }>({});

  // Ref for the canvas wrapper (used by half-screen touch control)
  const wrapperRef = useRef<HTMLDivElement>(null);
  // Track touch IDs that are handled by the half-screen logic (not buttons)
  const halfTouchIds = useRef<Set<number>>(new Set());

  // Timers and Effects
  const boostTimerRef = useRef(0);
  const stunTimerRef = useRef(0);
  const shakeIntensityRef = useRef(0);
  const lastZoneRef = useRef(0);
  const milestoneEffectRef = useRef({ type: '', intensity: 0 });
  const soundsRef = useRef<{ [key: string]: HTMLAudioElement }>({});
  const lastSoundTimeRef = useRef<{ [key: string]: number }>({});

  // Load images and sounds — auto-start game once ready
  useEffect(() => {
    const loadAssets = async () => {
      const imageAssets = {
        player: '/player-face.jpg',  // Static face image
        sigma: 'https://cdn-icons-png.flaticon.com/512/2583/2583344.png',
        cringe: 'https://cdn-icons-png.flaticon.com/512/179/179386.png',
        warning: 'https://cdn-icons-png.flaticon.com/512/564/564619.png',
        cloud: 'https://cdn-icons-png.flaticon.com/512/414/414927.png',
        star: 'https://cdn-icons-png.flaticon.com/512/1828/1828884.png',
      };

      const soundAssets = {
        jump: 'https://www.soundjay.com/buttons/sounds/button-10.mp3',
        fall: 'https://www.soundjay.com/human/sounds/man-scream-01.mp3',
        boost: 'https://www.soundjay.com/mechanical/sounds/power-up-01.mp3',
        gameover: 'https://www.soundjay.com/buttons/sounds/button-05.mp3',
      };

      const loadedImages: { [key: string]: HTMLImageElement } = {};
      const imagePromises = Object.entries(imageAssets).map(([key, url]) => {
        return new Promise((resolve) => {
          const img = new Image();
          img.src = url;
          img.onload = () => {
            loadedImages[key] = img;
            resolve(true);
          };
          img.onerror = () => {
            // Fallback: leave key unset so colored-circle fallback renders
            resolve(false);
          };
        });
      });

      const loadedSounds: { [key: string]: HTMLAudioElement } = {};
      const soundPromises = Object.entries(soundAssets).map(([key, url]) => {
        return new Promise((resolve) => {
          const audio = new Audio(url);
          audio.preload = 'auto';
          audio.oncanplaythrough = () => {
            loadedSounds[key] = audio;
            resolve(true);
          };
          audio.onerror = () => resolve(false);
        });
      });

      await Promise.all([...imagePromises, ...soundPromises]);
      imagesRef.current = loadedImages;
      soundsRef.current = loadedSounds;
      // Signal that assets are loaded — auto-start triggered via useEffect below
      setImagesLoaded(true);
    };

    loadAssets();
  }, []);

  const playSound = (name: string, debounce = 100) => {
    if (isMuted) return;
    const sound = soundsRef.current[name];
    if (!sound) return;

    const now = Date.now();
    const lastTime = lastSoundTimeRef.current[name] || 0;
    if (now - lastTime < debounce) return;

    sound.currentTime = 0;
    sound.play().catch(() => { });
    lastSoundTimeRef.current[name] = now;
  };

  // No upload handler — face is loaded statically from /public/player-face.jpg

  // Load static background music once on mount
  useEffect(() => {
    const audio = new Audio('/Roar_of_the_Champion.mp3');
    audio.loop = true;
    audio.volume = 0.4;
    bgMusicRef.current = audio;
    return () => {
      audio.pause();
    };
  }, []);

  // Start / stop background music based on game state
  useEffect(() => {
    const audio = bgMusicRef.current;
    if (!audio) return;
    if (gameState === 'PLAYING' && !isMuted) {
      audio.play().catch(() => { });
    } else {
      audio.pause();
    }
  }, [gameState, isMuted]);

  // Initialize (or re-initialize) game state
  const initGame = () => {
    playerRef.current = {
      x: CANVAS_WIDTH / 2 - PLAYER_SIZE / 2,
      y: CANVAS_HEIGHT - 300,
      vx: 0,
      vy: 0,
      isStunned: false,
      isBoosting: false,
      squash: 1,
      motionBlur: 0,
    };

    // Initial platforms
    const platforms: Platform[] = [];
    // Starting platform under the player
    platforms.push({
      x: CANVAS_WIDTH / 2 - PLATFORM_WIDTH / 2,
      y: CANVAS_HEIGHT - 150,
      anchorX: CANVAS_WIDTH / 2 - PLATFORM_WIDTH / 2,
      anchorY: CANVAS_HEIGHT - 150,
      width: PLATFORM_WIDTH,
      height: PLATFORM_HEIGHT,
      type: 'NORMAL',
      vx: 0,
      vy: 0,
      isBroken: false,
      vehicleKey: 'skateboard',
      rotation: 0,
      baseRotation: 0
    });

    // Generate initial platforms
    for (let i = 1; i < INITIAL_PLATFORM_COUNT; i++) {
      platforms.push(generatePlatform(CANVAS_HEIGHT - (i * (CANVAS_HEIGHT / INITIAL_PLATFORM_COUNT))));
    }

    platformsRef.current = platforms;
    collectiblesRef.current = [];
    cameraYRef.current = 0;
    maxScoreRef.current = 0;
    lastZoneRef.current = 0;
    milestoneEffectRef.current = { type: '', intensity: 0 };
    boostTimerRef.current = 0;
    stunTimerRef.current = 0;
    shakeIntensityRef.current = 0;
    setAuraPoints(0);
    setGameState('PLAYING');
  };

  // Auto-start: once assets are loaded, kick off the game immediately
  useEffect(() => {
    if (imagesLoaded) {
      initGame();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imagesLoaded]);

  const generatePlatform = (y: number): Platform => {
    const rand = Math.random();
    let type: PlatformType = 'NORMAL';
    let vx = 0;

    const score = maxScoreRef.current;
    let vehicleKey = 'skateboard';
    let pWidth = PLATFORM_WIDTH;
    let pHeight = PLATFORM_HEIGHT;
    let vy = 0;

    // Satellite spawning between 2000 and 3000
    if (score >= 2000 && score <= 3000 && Math.random() < 0.4) {
      type = 'SATELLITE';
      vehicleKey = 'satellite';
      pWidth = 80; // Smaller for difficulty
      pHeight = 15;
      vx = (Math.random() - 0.5) * 4;
      vy = (Math.random() - 0.5) * 2;
    } else if (score < 200) {
      const options = ['bicycle', 'skateboard', 'scooter'];
      vehicleKey = options[Math.floor(Math.random() * options.length)];
      pWidth = 120;
      pHeight = 20;
    } else if (score < 500) {
      const options = ['motorbike', 'car', 'jeep'];
      vehicleKey = options[Math.floor(Math.random() * options.length)];
      pWidth = 110;
      pHeight = 18;
    } else if (score < 1000) {
      const options = ['truck', 'sportscar', 'helicopter'];
      vehicleKey = options[Math.floor(Math.random() * options.length)];
      pWidth = 100;
      pHeight = 17;
    } else {
      const options = ['airplane', 'jet', 'rocket', 'ufo'];
      vehicleKey = options[Math.floor(Math.random() * options.length)];
      pWidth = 90; // Never too small, 90 is comfortable for 80px player
      pHeight = 15;
    }

    // Difficulty scaling: more moving/breaking platforms as score increases
    const difficulty = Math.min(0.5, score / 1000);

    // Vehicle-specific default behaviors
    if (['airplane', 'jet'].includes(vehicleKey)) {
      vx = (Math.random() > 0.5 ? 1 : -1) * (2 + score / 500); // Planes always move
    } else if (['bicycle', 'skateboard', 'scooter', 'motorbike'].includes(vehicleKey)) {
      if (rand < 0.4 + difficulty) {
        type = 'MOVING';
        vx = (Math.random() - 0.5) * (8 + score / 200); // Bikes move faster
      }
    } else if (rand < 0.1 + difficulty) {
      type = 'BREAKING';
    } else if (rand < 0.3 + difficulty) {
      type = 'MOVING';
      vx = (Math.random() - 0.5) * (4 + score / 300);
    }

    // Moon platforms between 1000 and 2000
    if (score >= 1000 && score <= 2000 && Math.random() < 0.15) {
      type = 'MOON';
    }

    const rot = (Math.random() - 0.5) * 6 * (Math.PI / 180);
    const startX = Math.random() * (CANVAS_WIDTH - pWidth);

    const platform = {
      x: startX,
      y: y,
      anchorX: startX,
      anchorY: y,
      width: pWidth,
      height: pHeight,
      type,
      vx,
      vy,
      isBroken: false,
      vehicleKey,
      rotation: rot,
      baseRotation: rot
    };

    // Randomly spawn collectibles on platforms
    if (Math.random() < 0.15) {
      const colType: CollectibleType = Math.random() < 0.4 ? 'SIGMA_BOOST' : 'CRINGE_ALARM';
      collectiblesRef.current.push({
        x: platform.x + (platform.width / 2) - 30,
        y: platform.y - 70,
        type: colType,
        width: 60,
        height: 60,
        isCollected: false
      });
    }

    return platform;
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      // Mirror arrow keys into the unified move flags
      if (e.code === 'ArrowLeft') moveRef.current.left = true;
      if (e.code === 'ArrowRight') moveRef.current.right = true;
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
      if (e.code === 'ArrowLeft') moveRef.current.left = false;
      if (e.code === 'ArrowRight') moveRef.current.right = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Touch control helpers — update the unified move flags + visual pressed state
  const pressLeft = () => { moveRef.current.left = true; setLeftPressed(true); };
  const releaseLeft = () => { moveRef.current.left = false; setLeftPressed(false); };
  const pressRight = () => { moveRef.current.right = true; setRightPressed(true); };
  const releaseRight = () => { moveRef.current.right = false; setRightPressed(false); };

  // Half-screen touch control: left half → move left, right half → move right.
  // Skips touches that originated on the on-screen buttons.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const isButton = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.closest('#touch-left') !== null || t.closest('#touch-right') !== null);

    const onStart = (e: TouchEvent) => {
      const rect = el.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (isButton(touch.target as EventTarget)) continue; // let button handle it
        halfTouchIds.current.add(touch.identifier);
        if (touch.clientX < midX) {
          moveRef.current.left = true;
        } else {
          moveRef.current.right = true;
        }
      }
    };

    const onMove = (e: TouchEvent) => {
      const rect = el.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (!halfTouchIds.current.has(touch.identifier)) continue;
        // Update direction if finger slides across the centre
        if (touch.clientX < midX) {
          moveRef.current.left = true;
          moveRef.current.right = false;
        } else {
          moveRef.current.right = true;
          moveRef.current.left = false;
        }
      }
    };

    const onEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (!halfTouchIds.current.has(touch.identifier)) continue;
        halfTouchIds.current.delete(touch.identifier);
        // Only clear the flag if no remaining half-screen touch is still held
        if (halfTouchIds.current.size === 0) {
          moveRef.current.left = false;
          moveRef.current.right = false;
        }
      }
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  useEffect(() => {
    if (gameState !== 'PLAYING') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let lastFrameTime = 0;
    // Target 30fps on mobile, 60fps on desktop
    const frameBudget = isMobile ? 1000 / 30 : 0;

    // Zero-cost shadow on mobile — calling shadowBlur even with 0 has no perf cost
    // Setting it to a value triggers expensive blurring. This wrapper enforces 0 on mobile.
    const setShadow = (blur: number, color: string) => {
      if (isMobile) {
        ctx.shadowBlur = 0;
      } else {
        ctx.shadowBlur = blur;
        ctx.shadowColor = color;
      }
    };

    const update = () => {
      const player = playerRef.current;
      const platforms = platformsRef.current;
      const collectibles = collectiblesRef.current;

      // Update timers
      if (boostTimerRef.current > 0) {
        boostTimerRef.current -= 16.67; // Approx 60fps
        player.isBoosting = true;
        shakeIntensityRef.current = 5;
      } else {
        player.isBoosting = false;
      }

      if (stunTimerRef.current > 0) {
        stunTimerRef.current -= 16.67;
        player.isStunned = true;
      } else {
        player.isStunned = false;
      }

      // Shake decay
      if (shakeIntensityRef.current > 0) {
        shakeIntensityRef.current *= 0.9;
        if (shakeIntensityRef.current < 0.1) shakeIntensityRef.current = 0;
      }

      // Input handling — driven by unified moveRef flags (keyboard + touch)
      if (!player.isStunned) {
        if (moveRef.current.left && !moveRef.current.right) {
          player.vx = -PLAYER_SPEED;
        } else if (moveRef.current.right && !moveRef.current.left) {
          player.vx = PLAYER_SPEED;
        } else {
          player.vx = 0; // Both held or neither held → stop
        }
      } else {
        player.vx = 0;
      }

      // Physics
      if (player.isBoosting) {
        player.vy = -30; // Rapid launch
      } else {
        player.vy += GRAVITY;
      }

      player.x += player.vx;
      player.y += player.vy;

      // Squash decay
      player.squash += (1 - player.squash) * 0.2;
      // Motion blur calculation
      player.motionBlur = Math.abs(player.vy) * 0.5;

      // Screen wrapping
      if (player.x + PLAYER_SIZE < 0) player.x = CANVAS_WIDTH;
      if (player.x > CANVAS_WIDTH) player.x = -PLAYER_SIZE;

      // Update platforms
      for (const platform of platforms) {
        // Horizontal movement (Cars, Planes, and generic Moving)
        if (platform.type === 'MOVING' || ['airplane', 'jet'].includes(platform.vehicleKey)) {
          platform.anchorX += platform.vx;
          platform.x = platform.anchorX; // Default x to anchorX
          if (platform.anchorX < 0 || platform.anchorX + platform.width > CANVAS_WIDTH) {
            platform.vx *= -1;
          }
        } else if (platform.type === 'SATELLITE') {
          platform.anchorX += platform.vx;
          platform.anchorY += platform.vy;

          // Floating animation
          const floatOffset = Math.sin(Date.now() / 500) * 5;
          platform.x = platform.anchorX;
          platform.y = platform.anchorY + floatOffset;

          // Bounce off edges
          if (platform.anchorX < 0 || platform.anchorX + platform.width > CANVAS_WIDTH) {
            platform.vx *= -1;
          }
          // Vertical bounds for satellite movement (keep them roughly in their zone)
          const zoneCenter = platform.anchorY; // This is a bit tricky since they move
          // Let's just let them drift but bounce if they go too far from start?
          // Or just bounce off top/bottom of screen if we want?
          // Actually, let's just let them move diagonally and wrap or bounce.
          // Bouncing is simpler for platforms.
        } else {
          platform.x = platform.anchorX; // Reset x to anchorX for oscillating platforms
          platform.y = platform.anchorY; // Reset to anchorY by default
        }

        // Shaky motion for bikes
        if (['bicycle', 'skateboard', 'scooter', 'motorbike'].includes(platform.vehicleKey)) {
          platform.rotation = platform.baseRotation + Math.sin(Date.now() / 40) * 0.03;
          platform.x = platform.anchorX + Math.sin(Date.now() / 30) * 2;
        }

        // Hover for helicopters
        if (platform.vehicleKey === 'helicopter') {
          platform.y = platform.anchorY + Math.sin(Date.now() / 400) * 15;
        }

        // Vertical thrust for rockets
        if (platform.vehicleKey === 'rocket') {
          platform.y = platform.anchorY + Math.sin(Date.now() / 150) * 8;
        }

        // UFO erratic hover
        if (platform.vehicleKey === 'ufo') {
          platform.y = platform.anchorY + Math.sin(Date.now() / 200) * 5;
          platform.x = platform.anchorX + Math.cos(Date.now() / 300) * 30;
        }
      }

      // Platform collisions (only when falling and not boosting)
      if (player.vy > 0 && !player.isBoosting) {
        for (const platform of platforms) {
          if (platform.isBroken) continue;

          if (
            player.x < platform.x + platform.width &&
            player.x + PLAYER_SIZE > platform.x &&
            player.y + PLAYER_SIZE > platform.y &&
            player.y + PLAYER_SIZE < platform.y + platform.height + player.vy
          ) {
            player.vy = platform.type === 'MOON' ? MOON_JUMP_FORCE : JUMP_FORCE;
            player.y = platform.y - PLAYER_SIZE;
            player.squash = 0.6; // Squash on landing
            playSound('jump');

            if (platform.type === 'BREAKING') {
              platform.isBroken = true;
            }
            break;
          }
        }
      }

      // Collectible collisions
      for (const col of collectibles) {
        if (col.isCollected) continue;

        if (
          player.x < col.x + col.width &&
          player.x + PLAYER_SIZE > col.x &&
          player.y < col.y + col.height &&
          player.y + PLAYER_SIZE > col.y
        ) {
          col.isCollected = true;
          if (col.type === 'SIGMA_BOOST') {
            boostTimerRef.current = 3000;
            playSound('boost');
          } else if (col.type === 'CRINGE_ALARM') {
            stunTimerRef.current = 1000;
            player.vy = 10; // Slight bump down
          }
        }
      }

      // Camera follow
      const targetCameraY = player.y - CANVAS_HEIGHT / 2;
      cameraYRef.current += (targetCameraY - cameraYRef.current) * 0.1; // Smooth follow

      // Score tracking
      const currentScore = Math.floor(Math.abs(Math.min(0, player.y - (CANVAS_HEIGHT - 200))) / 20);
      if (currentScore > maxScoreRef.current) {
        maxScoreRef.current = currentScore;
        setAuraPoints(currentScore);

        // Zone transition detection
        if (currentScore >= 1000 && lastZoneRef.current < 1000) {
          milestoneEffectRef.current = { type: 'SKY', intensity: 1.0 };
          lastZoneRef.current = 1000;
        } else if (currentScore >= 5000 && lastZoneRef.current < 5000) {
          milestoneEffectRef.current = { type: 'SPACE', intensity: 1.0 };
          lastZoneRef.current = 5000;
        } else if (currentScore >= 8000 && lastZoneRef.current < 8000) {
          milestoneEffectRef.current = { type: 'DEEP_SPACE', intensity: 1.0 };
          lastZoneRef.current = 8000;
        }
      }

      // Update milestone effect
      if (milestoneEffectRef.current.intensity > 0) {
        milestoneEffectRef.current.intensity -= 0.02;
      }

      // Platform generation & cleanup
      const lowestPlatform = platforms.reduce((prev, curr) => (prev.anchorY > curr.anchorY ? prev : curr));
      if (lowestPlatform.anchorY > cameraYRef.current + CANVAS_HEIGHT + 200) {
        platformsRef.current = platforms.filter(p => p !== lowestPlatform);
        const highestPlatform = platforms.reduce((prev, curr) => (prev.anchorY < curr.anchorY ? prev : curr));
        platformsRef.current.push(generatePlatform(highestPlatform.anchorY - (CANVAS_HEIGHT / INITIAL_PLATFORM_COUNT)));
      }

      // Collectible cleanup
      collectiblesRef.current = collectibles.filter(c => c.y < cameraYRef.current + CANVAS_HEIGHT + 200);

      // Game Over check
      if (player.y > cameraYRef.current + CANVAS_HEIGHT) {
        setGameState('GAMEOVER');
        setHighAura(prev => Math.max(prev, maxScoreRef.current));
        playSound('gameover');
      }

      // Falling sound trigger
      if (player.vy > 20 && player.y > cameraYRef.current + CANVAS_HEIGHT - 200) {
        playSound('fall', 2000);
      }
    };

    const render = () => {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = isMobile ? 'low' : 'high';

      const score = maxScoreRef.current;

      // Calculate background interpolation
      let currentStage = BG_STAGES[0];
      let nextStage = BG_STAGES[1];
      let factor = 0;

      for (let i = 0; i < BG_STAGES.length - 1; i++) {
        if (score >= BG_STAGES[i].threshold && score < BG_STAGES[i + 1].threshold) {
          currentStage = BG_STAGES[i];
          nextStage = BG_STAGES[i + 1];
          factor = (score - currentStage.threshold) / (nextStage.threshold - currentStage.threshold);
          break;
        }
        if (i === BG_STAGES.length - 2 && score >= BG_STAGES[i + 1].threshold) {
          currentStage = BG_STAGES[i + 1];
          nextStage = BG_STAGES[i + 1];
          factor = 0;
        }
      }

      const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
      const lerpColor = (c1: number[], c2: number[], f: number) => {
        const r = Math.round(lerp(c1[0], c2[0], f));
        const g = Math.round(lerp(c1[1], c2[1], f));
        const b = Math.round(lerp(c1[2], c2[2], f));
        return `rgb(${r}, ${g}, ${b})`;
      };

      const topColor = lerpColor(currentStage.top, nextStage.top, factor);
      const bottomColor = lerpColor(currentStage.bottom, nextStage.bottom, factor);
      const cloudAlpha = lerp(currentStage.clouds, nextStage.clouds, factor);
      const starAlpha = lerp(currentStage.stars, nextStage.stars, factor);
      const fogAlpha = lerp(currentStage.fog, nextStage.fog, factor);
      const buildingAlpha = lerp(currentStage.buildings, nextStage.buildings, factor);
      const nebulaAlpha = lerp(currentStage.nebula, nextStage.nebula, factor);
      const particleAlpha = lerp(currentStage.particles, nextStage.particles, factor);
      const dustAlpha = lerp(currentStage.dust, nextStage.dust, factor);

      // Draw background gradient
      const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
      grad.addColorStop(0, topColor);
      grad.addColorStop(1, bottomColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      // Draw Earth (Background Element)
      if (score > 1500) {
        ctx.save();
        // Earth appearance logic: Starts appearing at 1500, fully visible by 2000
        const earthAlpha = Math.min(1, (score - 1500) / 500);
        ctx.globalAlpha = earthAlpha;

        // Scale and Position: Shrinks and moves down as player ascends
        const scale = Math.max(0.2, 1 - (score - 2000) / 15000);
        const earthY = CANVAS_HEIGHT + 100 + (score - 2000) * 0.15;
        const earthRadius = 400 * scale;

        // Draw Atmosphere Glow
        const glowGrad = ctx.createRadialGradient(CANVAS_WIDTH / 2, earthY, earthRadius * 0.8, CANVAS_WIDTH / 2, earthY, earthRadius * 1.3);
        glowGrad.addColorStop(0, 'rgba(100, 200, 255, 0.5)');
        glowGrad.addColorStop(0.7, 'rgba(60, 150, 255, 0.2)');
        glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(CANVAS_WIDTH / 2, earthY, earthRadius * 1.3, 0, Math.PI * 2);
        ctx.fill();

        // Draw Earth Body
        const earthGrad = ctx.createRadialGradient(
          CANVAS_WIDTH / 2 - earthRadius * 0.3,
          earthY - earthRadius * 0.3,
          0,
          CANVAS_WIDTH / 2,
          earthY,
          earthRadius
        );
        earthGrad.addColorStop(0, '#4b9cd3'); // Ocean blue
        earthGrad.addColorStop(0.5, '#2e8b57'); // Forest green
        earthGrad.addColorStop(0.8, '#1a4a6e'); // Deep blue
        earthGrad.addColorStop(1, '#0a2a4e'); // Dark edge
        ctx.fillStyle = earthGrad;
        ctx.beginPath();
        ctx.arc(CANVAS_WIDTH / 2, earthY, earthRadius, 0, Math.PI * 2);
        ctx.fill();

        // Add subtle "clouds" on Earth surface
        ctx.globalAlpha = earthAlpha * 0.2;
        ctx.fillStyle = 'white';
        for (let i = 0; i < 6; i++) {
          const angle = i * (Math.PI / 3);
          const cx = CANVAS_WIDTH / 2 + Math.cos(angle) * earthRadius * 0.4;
          const cy = earthY + Math.sin(angle * 1.5) * earthRadius * 0.3;
          ctx.beginPath();
          ctx.ellipse(cx, cy, earthRadius * 0.3, earthRadius * 0.1, angle, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      // Draw Moon (Background Element)
      if (score > 500 && score < 3500) {
        ctx.save();
        // Moon appearance logic: Starts appearing at 500, fully visible by 1000, fades out after 2500
        let moonAlpha = 0;
        if (score < 1000) moonAlpha = (score - 500) / 500;
        else if (score < 2500) moonAlpha = 1;
        else moonAlpha = Math.max(0, 1 - (score - 2500) / 1000);

        ctx.globalAlpha = moonAlpha;

        // Position: Moves down as player ascends
        const moonY = -200 + (score - 1000) * 0.25;
        const moonRadius = 150;
        const moonX = CANVAS_WIDTH * 0.8;

        // Draw Moon Body
        const moonGrad = ctx.createRadialGradient(
          moonX - moonRadius * 0.3,
          moonY - moonRadius * 0.3,
          0,
          moonX,
          moonY,
          moonRadius
        );
        moonGrad.addColorStop(0, '#e0e0e0'); // Light grey
        moonGrad.addColorStop(0.8, '#bdbdbd'); // Mid grey
        moonGrad.addColorStop(1, '#9e9e9e'); // Dark grey
        ctx.fillStyle = moonGrad;
        ctx.beginPath();
        ctx.arc(moonX, moonY, moonRadius, 0, Math.PI * 2);
        ctx.fill();

        // Add craters
        ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
        const craters = [
          { x: -40, y: -30, r: 20 },
          { x: 30, y: 40, r: 25 },
          { x: 60, y: -50, r: 15 },
          { x: -70, y: 20, r: 12 },
          { x: 10, y: -80, r: 18 },
        ];
        craters.forEach(c => {
          ctx.beginPath();
          ctx.arc(moonX + c.x, moonY + c.y, c.r, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.restore();
      }

      const images = imagesRef.current;

      // Draw Nebula (Deep Space — skip on mobile: radial gradients are expensive)
      if (nebulaAlpha > 0 && !isMobile) {
        ctx.save();
        const nebulaParallax = cameraYRef.current * 0.05;
        const time = Date.now() * 0.0005;

        // Layer 1: Purple
        ctx.globalAlpha = nebulaAlpha * 0.3;
        const grad1 = ctx.createRadialGradient(
          CANVAS_WIDTH * 0.3 + Math.sin(time) * 50,
          (CANVAS_HEIGHT * 0.4 - nebulaParallax) % CANVAS_HEIGHT,
          0,
          CANVAS_WIDTH * 0.3 + Math.sin(time) * 50,
          (CANVAS_HEIGHT * 0.4 - nebulaParallax) % CANVAS_HEIGHT,
          CANVAS_WIDTH * 0.8
        );
        grad1.addColorStop(0, 'rgba(100, 0, 255, 0.4)');
        grad1.addColorStop(1, 'transparent');
        ctx.fillStyle = grad1;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

        // Layer 2: Blue
        ctx.globalAlpha = nebulaAlpha * 0.2;
        const grad2 = ctx.createRadialGradient(
          CANVAS_WIDTH * 0.7 + Math.cos(time * 0.7) * 50,
          (CANVAS_HEIGHT * 0.6 - nebulaParallax) % CANVAS_HEIGHT,
          0,
          CANVAS_WIDTH * 0.7 + Math.cos(time * 0.7) * 50,
          (CANVAS_HEIGHT * 0.6 - nebulaParallax) % CANVAS_HEIGHT,
          CANVAS_WIDTH * 0.8
        );
        grad2.addColorStop(0, 'rgba(0, 100, 255, 0.4)');
        grad2.addColorStop(1, 'transparent');
        ctx.fillStyle = grad2;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

        ctx.restore();
      }

      // Draw Stars (Far Parallax - Twinkling)
      if (images.star && starAlpha > 0) {
        const starSpacing = 200;
        const starParallax = cameraYRef.current * 0.1;
        ctx.save();
        for (let x = 0; x < CANVAS_WIDTH + starSpacing; x += starSpacing) {
          for (let y = -starSpacing; y < CANVAS_HEIGHT + starSpacing; y += starSpacing) {
            const drawY = ((y - starParallax) % (CANVAS_HEIGHT + starSpacing)) + starSpacing;
            const twinkle = 0.3 + Math.sin(Date.now() / 500 + x + y) * 0.2;
            ctx.globalAlpha = starAlpha * twinkle;
            ctx.drawImage(images.star, x + (y % 50), drawY, 10, 10);
          }
        }
        ctx.restore();
      }

      // Draw Clouds (Mid Parallax - Two Layers)
      if (images.cloud && cloudAlpha > 0) {
        // Layer 1: Farther/Slower
        const cloudSpacing1 = 500;
        const cloudParallax1 = cameraYRef.current * 0.2;
        const drift1 = Date.now() * 0.01;
        ctx.save();
        ctx.globalAlpha = cloudAlpha * 0.2;
        for (let x = -200; x < CANVAS_WIDTH + cloudSpacing1; x += cloudSpacing1) {
          for (let y = -cloudSpacing1; y < CANVAS_HEIGHT + cloudSpacing1; y += cloudSpacing1) {
            const drawX = ((x + drift1) % (CANVAS_WIDTH + cloudSpacing1)) - 100;
            const drawY = ((y - cloudParallax1) % (CANVAS_HEIGHT + cloudSpacing1)) + cloudSpacing1;
            ctx.drawImage(images.cloud, drawX, drawY, 120, 60);
          }
        }
        ctx.restore();

        // Layer 2: Closer/Faster
        const cloudSpacing2 = 400;
        const cloudParallax2 = cameraYRef.current * 0.4;
        const drift2 = Date.now() * 0.02;
        ctx.save();
        ctx.globalAlpha = cloudAlpha * 0.4;
        for (let x = -100; x < CANVAS_WIDTH + cloudSpacing2; x += cloudSpacing2) {
          for (let y = -cloudSpacing2; y < CANVAS_HEIGHT + cloudSpacing2; y += cloudSpacing2) {
            const drawX = ((x - drift2) % (CANVAS_WIDTH + cloudSpacing2)) - 50;
            const drawY = ((y - cloudParallax2) % (CANVAS_HEIGHT + cloudSpacing2)) + cloudSpacing2;
            ctx.drawImage(images.cloud, drawX, drawY, 180, 100);
          }
        }
        ctx.restore();
      }

      // Draw Dust Particles (Land)
      if (dustAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = dustAlpha * 0.3;
        ctx.fillStyle = '#8b7355'; // Dust color
        for (let i = 0; i < 15; i++) {
          const time = Date.now() * 0.001;
          const px = ((i * 137 + Math.sin(time + i) * 30) % CANVAS_WIDTH + CANVAS_WIDTH) % CANVAS_WIDTH;
          const py = ((i * 243 - cameraYRef.current * 0.6 + Math.cos(time * 0.5 + i) * 20) % CANVAS_HEIGHT + CANVAS_HEIGHT) % CANVAS_HEIGHT;
          ctx.beginPath();
          ctx.arc(px, py, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw Particles (Space)
      if (particleAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = particleAlpha * 0.5;
        ctx.fillStyle = '#ffffff';
        for (let i = 0; i < 20; i++) {
          const px = (Math.sin(Date.now() / 1000 + i) * 0.5 + 0.5) * CANVAS_WIDTH;
          const py = ((i * 100 - cameraYRef.current * 0.5) % CANVAS_HEIGHT + CANVAS_HEIGHT) % CANVAS_HEIGHT;
          ctx.beginPath();
          ctx.arc(px, py, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw Buildings/Silhouettes (Land)
      if (buildingAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = buildingAlpha;
        ctx.fillStyle = '#050505';
        const groundY = CANVAS_HEIGHT - cameraYRef.current * 0.5;
        if (groundY < CANVAS_HEIGHT + 200) {
          // Simple silhouettes
          for (let i = 0; i < 10; i++) {
            const w = 80 + (i * 30) % 100;
            const h = 150 + (i * 70) % 200;
            ctx.fillRect(i * 100 - 50, groundY - h, w, h);
          }
          ctx.fillRect(0, groundY, CANVAS_WIDTH, 500);
        }
        ctx.restore();
      }

      // Fog Effect (Land)
      if (fogAlpha > 0) {
        const fogGrad = ctx.createLinearGradient(0, CANVAS_HEIGHT - 300, 0, CANVAS_HEIGHT);
        fogGrad.addColorStop(0, 'transparent');
        fogGrad.addColorStop(1, `rgba(255, 255, 255, ${fogAlpha * 0.2})`);
        ctx.fillStyle = fogGrad;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      }

      // Milestone Effects
      const effect = milestoneEffectRef.current;
      if (effect.intensity > 0) {
        ctx.save();
        if (effect.type === 'SKY') {
          // Quick light flash
          ctx.fillStyle = `rgba(255, 255, 255, ${effect.intensity * 0.4})`;
          ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        } else if (effect.type === 'SPACE') {
          // Subtle screen fade
          ctx.fillStyle = `rgba(0, 0, 0, ${effect.intensity * 0.5})`;
          ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        } else if (effect.type === 'DEEP_SPACE') {
          // Glow pulse
          const pulse = Math.sin(Date.now() / 100) * 0.5 + 0.5;
          ctx.strokeStyle = `rgba(150, 50, 255, ${effect.intensity * pulse})`;
          ctx.lineWidth = 20;
          ctx.strokeRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        }
        ctx.restore();
      }

      ctx.globalAlpha = 1.0;

      // Note: player image may be absent on first frame; body still renders via fallback
      ctx.save();

      // Apply screen shake
      if (shakeIntensityRef.current > 0) {
        const sx = (Math.random() - 0.5) * shakeIntensityRef.current;
        const sy = (Math.random() - 0.5) * shakeIntensityRef.current;
        ctx.translate(sx, sy);
      }

      // Translate view based on camera
      ctx.translate(0, -cameraYRef.current);

      // Draw platforms
      for (const platform of platformsRef.current) {
        if (platform.isBroken) continue;

        ctx.save();

        // Add slight float for helicopters/UFOs
        let drawY = platform.y;
        if (platform.vehicleKey === 'helicopter' || platform.vehicleKey === 'ufo') {
          drawY += Math.sin(Date.now() / 300) * 5;
        }

        const screenY = drawY - cameraYRef.current;
        const perspectiveScale = 1 + (screenY / CANVAS_HEIGHT) * 0.15;
        const pulse = 1 + Math.sin(Date.now() / 400) * 0.015; // 1.5% pulse

        ctx.translate(platform.x + platform.width / 2, drawY + platform.height / 2);
        ctx.scale(perspectiveScale * pulse, perspectiveScale * pulse);
        ctx.rotate(platform.rotation);

        // Define Neon Colors
        const neonColors: { [key: string]: string } = {
          bicycle: '#ffff00', // Yellow
          skateboard: '#ffff00',
          scooter: '#ffff00',
          motorbike: '#00ff00', // Lime
          car: '#00ffff', // Cyan
          jeep: '#00ffff',
          truck: '#ffaa00', // Orange
          sportscar: '#ff00ff', // Pink
          helicopter: '#ff00ff',
          airplane: '#00ffff',
          jet: '#ff00ff',
          rocket: '#ffaa00',
          ufo: '#00ff00',
        };

        const color = neonColors[platform.vehicleKey] || '#ffffff';
        const w = platform.width;
        const h = platform.height;

        // 1. Draw Soft Shadow
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.filter = 'blur(4px)';
        ctx.beginPath();
        ctx.ellipse(0, platform.height / 2 + 8, platform.width / 2.2, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 2. Draw Geometric Shape
        if (platform.type === 'MOON') {
          ctx.beginPath();
          ctx.roundRect(-w / 2, -h / 2, w, h, 8);
          ctx.fillStyle = '#e0e0e0';
          ctx.fill();
          ctx.strokeStyle = '#bdbdbd';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Add small craters to platform
          ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
          ctx.beginPath();
          ctx.arc(-w * 0.3, 0, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(w * 0.2, -2, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          setShadow(isMobile ? 0 : 20, color);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';

          const drawHighlight = (x: number, y: number, width: number) => {
            ctx.save();
            ctx.shadowBlur = 0;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + 4, y + 2);
            ctx.lineTo(x + width - 4, y + 2);
            ctx.stroke();
            ctx.restore();
          };

          switch (platform.vehicleKey) {
            case 'bicycle':
            case 'skateboard':
            case 'scooter':
              // Thin horizontal bar with two small circles (wheels)
              ctx.beginPath();
              ctx.roundRect(-w / 2, -h / 4, w, h / 2, 5);
              ctx.stroke();
              ctx.fill();
              drawHighlight(-w / 2, -h / 4, w);
              // Wheels
              ctx.beginPath();
              ctx.arc(-w / 3, h / 4, 6, 0, Math.PI * 2);
              ctx.arc(w / 3, h / 4, 6, 0, Math.PI * 2);
              ctx.stroke();
              break;

            case 'car':
            case 'jeep':
            case 'sportscar':
              // Wide rectangle with two circles underneath
              ctx.beginPath();
              ctx.roundRect(-w / 2, -h / 2, w, h * 0.7, 5);
              ctx.stroke();
              ctx.fill();
              drawHighlight(-w / 2, -h / 2, w);
              // Wheels
              ctx.beginPath();
              ctx.arc(-w / 3, h / 4, 8, 0, Math.PI * 2);
              ctx.arc(w / 3, h / 4, 8, 0, Math.PI * 2);
              ctx.stroke();
              break;

            case 'motorbike':
              // Smaller rectangle + two wheels, slightly angled
              ctx.save();
              ctx.rotate(-0.1);
              ctx.beginPath();
              ctx.roundRect(-w / 2.5, -h / 2, w * 0.8, h * 0.6, 5);
              ctx.stroke();
              ctx.fill();
              drawHighlight(-w / 2.5, -h / 2, w * 0.8);
              ctx.beginPath();
              ctx.arc(-w / 3, h / 4, 7, 0, Math.PI * 2);
              ctx.arc(w / 4, h / 4, 7, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
              break;

            case 'truck':
              // Long rectangle (larger landing area)
              ctx.beginPath();
              ctx.roundRect(-w / 2, -h / 2, w, h * 0.8, 5);
              ctx.stroke();
              ctx.fill();
              drawHighlight(-w / 2, -h / 2, w);
              // Cab detail
              ctx.beginPath();
              ctx.moveTo(w / 4, -h / 2);
              ctx.lineTo(w / 4, h / 4);
              ctx.stroke();
              break;

            case 'helicopter':
              // Rectangle + small spinning rotor line on top
              ctx.beginPath();
              ctx.roundRect(-w / 3, -h / 4, w * 0.6, h * 0.6, 10);
              ctx.stroke();
              ctx.fill();
              drawHighlight(-w / 3, -h / 4, w * 0.6);
              // Rotor
              const rotorAngle = Date.now() / 50;
              ctx.beginPath();
              ctx.moveTo(Math.cos(rotorAngle) * 40, -h / 2);
              ctx.lineTo(Math.cos(rotorAngle + Math.PI) * 40, -h / 2);
              ctx.stroke();
              // Rotor stem
              ctx.beginPath();
              ctx.moveTo(0, -h / 4);
              ctx.lineTo(0, -h / 2);
              ctx.stroke();
              break;

            case 'airplane':
            case 'jet':
              // Long thin body with small wings
              ctx.beginPath();
              ctx.roundRect(-w / 2, -h / 6, w, h / 3, 10); // Body
              ctx.stroke();
              ctx.fill();
              drawHighlight(-w / 2, -h / 6, w);
              // Wings
              ctx.beginPath();
              ctx.moveTo(-w / 6, -h / 6);
              ctx.lineTo(0, -h);
              ctx.lineTo(w / 6, -h / 6);
              ctx.stroke();
              break;

            case 'rocket':
              // Vertical base with flame effect underneath
              ctx.beginPath();
              ctx.roundRect(-w / 4, -h / 2, w / 2, h, 10);
              ctx.stroke();
              ctx.fill();
              drawHighlight(-w / 4, -h / 2, w / 2);
              // Fins
              ctx.beginPath();
              ctx.moveTo(-w / 4, h / 4);
              ctx.lineTo(-w / 2, h / 2);
              ctx.lineTo(-w / 4, h / 2);
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(w / 4, h / 4);
              ctx.lineTo(w / 2, h / 2);
              ctx.lineTo(w / 4, h / 2);
              ctx.stroke();
              // Flame
              if (Math.random() > 0.5) {
                ctx.strokeStyle = '#ff4400';
                ctx.beginPath();
                ctx.moveTo(-w / 6, h / 2);
                ctx.lineTo(0, h);
                ctx.lineTo(w / 6, h / 2);
                ctx.stroke();
              }
              break;

            case 'ufo':
              // Saucer shape
              ctx.beginPath();
              ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fill();
              // Dome
              ctx.beginPath();
              ctx.arc(0, -h / 4, w / 4, Math.PI, 0);
              ctx.stroke();
              break;

            case 'satellite':
              // Central body
              ctx.fillStyle = '#94a3b8'; // Slate 400
              ctx.strokeStyle = '#64748b'; // Slate 500
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.roundRect(-w / 4, -h / 2, w / 2, h, 2);
              ctx.fill();
              ctx.stroke();

              // Solar Panels (Side panels)
              ctx.fillStyle = '#1e40af'; // Blue 800
              ctx.strokeStyle = '#3b82f6'; // Blue 500

              // Left Panel
              ctx.beginPath();
              ctx.roundRect(-w / 2, -h / 1.5, w / 4, h * 1.3, 2);
              ctx.fill();
              ctx.stroke();
              // Panel grid lines
              ctx.beginPath();
              ctx.moveTo(-w / 2, -h / 4);
              ctx.lineTo(-w / 4, -h / 4);
              ctx.moveTo(-w / 2, h / 4);
              ctx.lineTo(-w / 4, h / 4);
              ctx.stroke();

              // Right Panel
              ctx.beginPath();
              ctx.roundRect(w / 4, -h / 1.5, w / 4, h * 1.3, 2);
              ctx.fill();
              ctx.stroke();
              // Panel grid lines
              ctx.beginPath();
              ctx.moveTo(w / 4, -h / 4);
              ctx.lineTo(w / 2, -h / 4);
              ctx.moveTo(w / 4, h / 4);
              ctx.lineTo(w / 2, h / 4);
              ctx.stroke();

              // Antenna on top
              ctx.strokeStyle = '#94a3b8';
              ctx.beginPath();
              ctx.moveTo(0, -h / 2);
              ctx.lineTo(0, -h);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(0, -h, 3, 0, Math.PI * 2);
              ctx.fill();
              break;

            default:
              ctx.beginPath();
              ctx.roundRect(-w / 2, -h / 2, w, h, 5);
              ctx.stroke();
              ctx.fill();
              drawHighlight(-w / 2, -h / 2, w);
          }
        }

        // Draw warning icon on top if breaking
        if (platform.type === 'BREAKING' && images.warning) {
          ctx.drawImage(images.warning, -20, -h / 2 - 50, 40, 40);
        }

        ctx.restore();
      }

      // Draw collectibles
      for (const col of collectiblesRef.current) {
        if (col.isCollected) continue;
        const img = col.type === 'SIGMA_BOOST' ? images.sigma : images.cringe;
        if (img) {
          ctx.drawImage(img, col.x, col.y, col.width, col.height);
        }
      }

      // Draw player
      ctx.save();
      const p = playerRef.current;

      // Calculate bobbing and tilting
      const bobY = Math.sin(Date.now() / 200) * 3;
      const tilt = p.vx * 0.05;

      // 1. Draw Player Drop Shadow (skip on mobile for perf)
      if (!isMobile) {
        ctx.save();
        ctx.translate(p.x + PLAYER_SIZE / 2, p.y + PLAYER_SIZE + 10);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.filter = 'blur(6px)';
        ctx.beginPath();
        ctx.ellipse(0, 0, PLAYER_SIZE / 2.5, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.translate(p.x + PLAYER_SIZE / 2, p.y + PLAYER_SIZE / 2 + bobY);
      ctx.rotate(tilt);

      // Apply Squash and Stretch
      ctx.scale(1 / p.squash, p.squash);

      // Apply Motion Blur (skip on mobile)
      if (!isMobile && p.motionBlur > 2) {
        setShadow(p.motionBlur, 'rgba(255, 255, 255, 0.2)');
      }

      if (p.isStunned) {
        ctx.globalAlpha = 0.5;
        ctx.filter = 'grayscale(100%)';
      }
      if (p.isBoosting) {
        setShadow(isMobile ? 0 : 20, '#00ff00');
      }

      // 1. Draw Human Body
      ctx.strokeStyle = '#fff';
      ctx.fillStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';

      // Body (Torso)
      const torsoTop = -PLAYER_SIZE / 6;
      const torsoBottom = PLAYER_SIZE / 4;
      ctx.beginPath();
      ctx.roundRect(-12, torsoTop, 24, torsoBottom - torsoTop, 4);
      ctx.stroke();
      ctx.fill();

      // Arms
      const armSwing = Math.sin(Date.now() / 150) * 5;
      ctx.beginPath();
      // Left arm
      ctx.moveTo(-12, torsoTop + 10);
      ctx.lineTo(-25, torsoTop + 25 + armSwing);
      // Right arm
      ctx.moveTo(12, torsoTop + 10);
      ctx.lineTo(25, torsoTop + 25 - armSwing);
      ctx.stroke();

      // Legs
      // Stretch legs when jumping/falling
      const legStretch = Math.min(Math.abs(p.vy) * 0.5, 15);
      ctx.beginPath();
      // Left leg
      ctx.moveTo(-8, torsoBottom);
      ctx.lineTo(-12, PLAYER_SIZE / 2 + legStretch);
      // Right leg
      ctx.moveTo(8, torsoBottom);
      ctx.lineTo(12, PLAYER_SIZE / 2 + legStretch);
      ctx.stroke();

      // 2. Draw Head with Clipped Face
      const headRadius = 54; // 3x larger (was 18)
      // Add bounce effect based on squash
      const headBounce = (1 - p.squash) * 40;
      const headY = torsoTop - headRadius - 5 + headBounce;

      // Subtle shadow under head (on the torso)
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.beginPath();
      ctx.ellipse(0, torsoTop + 2, 25, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(0, headY);

      // Create circular clip for the face
      ctx.beginPath();
      ctx.arc(0, 0, headRadius, 0, Math.PI * 2);
      ctx.clip();

      // Draw the static face image clipped to a circle
      const img = images.player;
      if (img && img.complete && img.naturalWidth > 0) {
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(
          img,
          sx, sy, minDim, minDim,
          -headRadius, -headRadius,
          headRadius * 2, headRadius * 2
        );
      } else {
        // Fallback: warm skin-tone circle
        const faceGrad = ctx.createRadialGradient(-headRadius * 0.2, -headRadius * 0.2, 0, 0, 0, headRadius);
        faceGrad.addColorStop(0, '#f5c5a0');
        faceGrad.addColorStop(1, '#c8845a');
        ctx.fillStyle = faceGrad;
        ctx.beginPath();
        ctx.arc(0, 0, headRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Head outline with glow border
      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.shadowBlur = 15;
      ctx.shadowColor = 'rgba(255, 255, 255, 0.6)';
      ctx.beginPath();
      ctx.arc(0, headY, headRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 3. Special Effects (Wand/Glow if boosting)
      if (p.isBoosting) {
        ctx.save();
        ctx.translate(25, torsoTop + 25);
        ctx.fillStyle = '#fff';
        ctx.shadowBlur = 20;
        ctx.shadowColor = '#00ff00';
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();

      ctx.restore();
    };

    const loop = (timestamp: number) => {
      // Throttle to 30fps on mobile to reduce CPU load
      if (isMobile && timestamp - lastFrameTime < frameBudget) {
        animationFrameId = requestAnimationFrame(loop);
        return;
      }
      lastFrameTime = timestamp;
      update();
      render();
      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [gameState]);

  return (
    <div className="min-h-screen bg-neutral-900 flex flex-col items-center justify-center font-sans text-white p-4">
      <div className="mb-4 text-center relative w-full max-w-[400px]">
        <h1 className="text-4xl font-bold tracking-tighter mb-2 italic">NEON JUMPER</h1>
        <div className="flex gap-8 justify-center text-sm font-mono uppercase tracking-widest opacity-70">
          <div>Aura Points: {auraPoints}</div>
          <div>Max Aura: {highAura}</div>
        </div>

        {/* Mute / Unmute */}
        <button
          onClick={() => {
            const next = !isMuted;
            setIsMuted(next);
          }}
          className="absolute right-0 top-0 p-2 hover:bg-white/10 rounded-full transition-colors"
          title={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
      </div>

      <div ref={wrapperRef} className="relative border-4 border-white/10 rounded-xl overflow-hidden shadow-2xl" style={{ width: '400px', height: '600px' }}>
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="block w-full h-full"
          style={{ touchAction: 'none' }}
          id="game-canvas"
        />

        {gameState === 'START' && (
          <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-8 h-8 border-4 border-white/20 border-t-white rounded-full animate-spin" />
            <p className="text-xs font-mono uppercase tracking-widest opacity-50 mt-4">Loading...</p>
          </div>
        )}

        {gameState === 'GAMEOVER' && (
          <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center p-8 text-center">
            <h2 className="text-4xl font-black text-red-500 mb-2 italic">L + RATIO</h2>
            <div className="text-xs font-mono uppercase tracking-widest opacity-50 mb-2">Aura Lost</div>
            <div className="text-6xl font-bold mb-8">{auraPoints}</div>
            <button
              onClick={initGame}
              className="bg-white text-black px-8 py-3 rounded-full font-bold hover:bg-yellow-400 transition-colors uppercase tracking-widest text-sm"
              id="restart-button"
            >
              Regain Aura
            </button>
          </div>
        )}

        {/* ── Mobile touch controls ── */}
        {gameState === 'PLAYING' && (() => {
          // Shared style builder
          const btnStyle = (pressed: boolean): React.CSSProperties => ({
            touchAction: 'none',
            transition: 'transform 0.08s ease, opacity 0.08s ease',
            transform: pressed ? 'scale(1.15)' : 'scale(1)',
            opacity: pressed ? 1 : 0.65,
          });
          const spanStyle = (pressed: boolean): React.CSSProperties => ({
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: '100%', height: '100%', borderRadius: '50%',
            background: pressed ? 'rgba(255,220,0,0.35)' : 'rgba(255,220,0,0.15)',
            border: `3px solid rgba(255,220,0,${pressed ? 1 : 0.7})`,
            boxShadow: pressed
              ? '0 0 28px rgba(255,220,0,0.9), 0 0 8px rgba(255,220,0,0.6)'
              : '0 0 18px rgba(255,220,0,0.5)',
            fontSize: 28,
            color: pressed ? '#ffd700' : 'rgba(255,220,0,0.9)',
            userSelect: 'none' as const,
          });

          return (
            <>
              {/* LEFT button */}
              <button
                id="touch-left"
                onTouchStart={(e) => { e.preventDefault(); pressLeft(); }}
                onTouchEnd={(e) => { e.preventDefault(); releaseLeft(); }}
                onTouchCancel={(e) => { e.preventDefault(); releaseLeft(); }}
                onMouseDown={pressLeft}
                onMouseUp={releaseLeft}
                onMouseLeave={releaseLeft}
                style={btnStyle(leftPressed)}
                className="absolute bottom-6 left-4 w-20 h-20 rounded-full flex items-center justify-center select-none"
                aria-label="Move left"
              >
                <span style={spanStyle(leftPressed)}>◀</span>
              </button>

              {/* RIGHT button */}
              <button
                id="touch-right"
                onTouchStart={(e) => { e.preventDefault(); pressRight(); }}
                onTouchEnd={(e) => { e.preventDefault(); releaseRight(); }}
                onTouchCancel={(e) => { e.preventDefault(); releaseRight(); }}
                onMouseDown={pressRight}
                onMouseUp={releaseRight}
                onMouseLeave={releaseRight}
                style={btnStyle(rightPressed)}
                className="absolute bottom-6 right-4 w-20 h-20 rounded-full flex items-center justify-center select-none"
                aria-label="Move right"
              >
                <span style={spanStyle(rightPressed)}>▶</span>
              </button>
            </>
          );
        })()}
      </div>

      <div className="mt-8 flex gap-4 opacity-50 text-[10px] uppercase tracking-widest font-mono">
        <span>Arrows to Move</span>
        <span>•</span>
        <span>Auto-Bounce</span>
        <span>•</span>
        <span>Infinite Height</span>
      </div>
    </div>
  );
}
