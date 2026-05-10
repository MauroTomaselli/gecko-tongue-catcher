// ===== GLOBALS =====
let scene, camera, renderer, clock;
let geckoGroup, mouthPos = new THREE.Vector3();
let flies = [], particles = [];
let tongue = null, tongueTip = null, tongueGroup = null;
let score = 0, combo = 0, comboTimer = 0, fliesCaught = 0;
let isExtending = false, isRetracting = false;
let tongueTarget = null, tongueTargetPoint = new THREE.Vector3(), tongueProgress = 0;
const MAX_TONGUE_LENGTH = 10;
let gameStarted = false, spawnTimer = 0, difficulty = 1;
let powerups = [], magnetActive = false, magnetTimer = 0, magnetRing = null;
let multiTongues = [], butterflySpawnTimer = 5;
let storedPowerups = [null, null];
let envPhase = 0; // 0 = night, 1 = dawn, 2 = day
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const TONGUE_SPEED = 8;
const FLY_SPAWN_INTERVAL = 1.5;
const MAX_FLIES = 12;

// ===== INIT =====
function init() {
    clock = new THREE.Clock();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a1a0a);
    scene.fog = new THREE.FogExp2(0x0a1a0a, 0.025);

    camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 3, 11);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game-canvas'), antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    setupLights();
    createEnvironment();
    geckoGroup = createGecko();
    scene.add(geckoGroup);
    createTongue();

    window.addEventListener('resize', onResize);
    
    // Unified input handling
    window.addEventListener('click', (e) => {
        if (e.target.closest('.inventory-slot') || e.target.closest('button')) return;
        triggerShoot(e.clientX, e.clientY);
    });
    
    window.addEventListener('touchstart', (e) => {
        if (e.target.closest('.inventory-slot') || e.target.closest('button')) return;
        e.preventDefault();
        const touch = e.touches[0];
        triggerShoot(touch.clientX, touch.clientY);
    }, {passive: false});

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('touchmove', (e) => {
        e.preventDefault();
        const touch = e.touches[0];
        onMouseMove({ clientX: touch.clientX, clientY: touch.clientY });
    }, {passive: false});

    window.addEventListener('keydown', (e) => {
        if (e.key === '1') usePowerupSlot(0);
        if (e.key === '2') usePowerupSlot(1);
    });
    document.getElementById('start-button').addEventListener('click', startGame);

    onResize(); // Set initial camera based on screen ratio
    animate();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0x334433, 0.6));
    const dir = new THREE.DirectionalLight(0xffeedd, 1.0);
    dir.position.set(5, 10, 7);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    scene.add(dir);
    const rim = new THREE.PointLight(0x00ff88, 0.5, 20);
    rim.position.set(-5, 5, -3);
    scene.add(rim);
    const fill = new THREE.PointLight(0x4488ff, 0.3, 15);
    fill.position.set(3, 2, 8);
    scene.add(fill);
}

function createEnvironment() {
    // Ground
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(40, 40),
        new THREE.MeshStandardMaterial({ color: 0x1a2e1a, roughness: 0.9 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2.5;
    ground.receiveShadow = true;
    scene.add(ground);

    // Rock for gecko
    const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.5, 1),
        new THREE.MeshStandardMaterial({ color: 0x4a4a3a, roughness: 0.95, flatShading: true })
    );
    rock.scale.set(1.2, 0.4, 0.8);
    rock.position.set(0, -1.8, 0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);

    // Background plants
    for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const r = 8 + Math.random() * 5;
        const plant = new THREE.Mesh(
            new THREE.ConeGeometry(0.5 + Math.random() * 0.5, 3 + Math.random() * 3, 6),
            new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.3 + Math.random() * 0.1, 0.5, 0.15 + Math.random() * 0.1) })
        );
        plant.position.set(Math.cos(angle) * r, -1, Math.sin(angle) * r);
        scene.add(plant);
    }

    // Fireflies in background
    const ffGeo = new THREE.BufferGeometry();
    const ffPos = [];
    for (let i = 0; i < 50; i++) {
        ffPos.push((Math.random() - 0.5) * 30, Math.random() * 8 - 1, (Math.random() - 0.5) * 20 - 5);
    }
    ffGeo.setAttribute('position', new THREE.Float32BufferAttribute(ffPos, 3));
    const ffMat = new THREE.PointsMaterial({ color: 0xaaff44, size: 0.08, transparent: true, opacity: 0.6 });
    const fireflies = new THREE.Points(ffGeo, ffMat);
    fireflies.userData.type = 'fireflies';
    scene.add(fireflies);
}

// ===== GECKO =====
function createGecko() {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4CAF50, roughness: 0.65, metalness: 0.05 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2E7D32, roughness: 0.7 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0x81C784, roughness: 0.8 });

    // Body
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 24), bodyMat);
    body.scale.set(1.0, 0.55, 1.4);
    body.position.set(0, -0.3, -0.3);
    body.castShadow = true;
    body.userData.isBelly = true;
    g.add(body);

    // Crest/Scales on back
    for(let i=0; i<6; i++) {
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 4), darkMat);
        crest.position.set(0, 0.25 - i*0.03, 0.5 - i*0.3);
        crest.rotation.x = -0.5;
        g.add(crest);
    }

    // Belly
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.85, 24, 24), bellyMat);
    belly.scale.set(0.85, 0.4, 1.2);
    belly.position.set(0, -0.55, -0.2);
    g.add(belly);

    // Spots
    for (let i = 0; i < 10; i++) {
        const spot = new THREE.Mesh(new THREE.SphereGeometry(0.1 + Math.random() * 0.1, 8, 8), darkMat);
        const a = Math.random() * Math.PI * 2;
        const r = 0.4 + Math.random() * 0.4;
        spot.position.set(Math.cos(a) * r, -0.05 + Math.random() * 0.15, -0.3 + Math.sin(a) * r * 1.2);
        g.add(spot);
    }

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 24), bodyMat);
    head.scale.set(1.15, 0.65, 0.9);
    head.position.set(0, 0.05, 1.05);
    head.castShadow = true;
    g.add(head);

    // Upper jaw
    const uj = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), bodyMat);
    uj.scale.set(1.0, 0.5, 0.8);
    uj.position.set(0, 0.1, 1.65);
    g.add(uj);

    // Lower jaw
    const lj = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), bodyMat);
    lj.rotation.x = Math.PI;
    lj.scale.set(0.9, 0.4, 0.7);
    lj.position.set(0, -0.25, 1.6);
    g.add(lj);

    // Mouth interior
    const mi = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), new THREE.MeshStandardMaterial({ color: 0xd32f2f, side: THREE.DoubleSide }));
    mi.position.set(0, -0.05, 1.55);
    g.add(mi);

    // Eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xFFD600, roughness: 0.2, metalness: 0.1 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
    g.userData.pupils = [];
    [-1, 1].forEach(s => {
        const bump = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), bodyMat);
        bump.position.set(s * 0.5, 0.45, 1.0);
        g.add(bump);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), eyeMat);
        eye.position.set(s * 0.5, 0.52, 1.12);
        g.add(eye);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), pupilMat);
        pupil.scale.set(0.5, 1, 0.8);
        pupil.position.set(s * 0.5, 0.52, 1.33);
        g.add(pupil);
        g.userData.pupils.push(pupil);
    });

    // Legs
    const legPositions = [
        { x: -1, z: 0.4, rot: 0.6 }, { x: 1, z: 0.4, rot: -0.6 },
        { x: -1.1, z: -0.7, rot: 0.7 }, { x: 1.1, z: -0.7, rot: -0.7 }
    ];
    legPositions.forEach(lp => {
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.6, 4, 8), bodyMat);
        leg.position.set(lp.x, -0.6, lp.z);
        leg.rotation.z = lp.rot;
        g.add(leg);
        // Toes with suction cups
        for (let t = -1; t <= 1; t++) {
            const toe = new THREE.Group();
            const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.15, 4, 4), bodyMat);
            const pad = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), bellyMat);
            pad.position.set(0, -0.08, 0);
            pad.scale.set(1, 0.5, 1);
            toe.add(finger);
            toe.add(pad);
            
            toe.position.set(lp.x + Math.sign(lp.x) * 0.3, -0.85, lp.z + t * 0.12);
            toe.rotation.z = lp.rot * 0.5;
            toe.rotation.x = t * 0.2;
            g.add(toe);
        }
    });

    // Tail
    const tailParts = 8;
    for (let i = 0; i < tailParts; i++) {
        const t = i / tailParts;
        const tp = new THREE.Mesh(
            new THREE.SphereGeometry(0.18 * (1 - t * 0.8), 8, 8),
            bodyMat
        );
        tp.position.set(Math.sin(t * 1.5) * 0.5 * t, -0.4 - t * 0.15, -1.0 - i * 0.35);
        g.add(tp);
    }

    g.position.set(0, -0.5, 0);
    return g;
}

// ===== TONGUE =====
function createTongue() {
    tongueGroup = new THREE.Group();
    const tMat = new THREE.MeshStandardMaterial({ color: 0xE91E63, roughness: 0.6 });
    tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1, 8), tMat);
    tongue.geometry.translate(0, 0.5, 0); // pivot at base
    tongueGroup.add(tongue);

    tongueTip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), new THREE.MeshStandardMaterial({ color: 0xF06292, roughness: 0.5 }));
    tongueGroup.add(tongueTip);

    tongueGroup.visible = false;
    scene.add(tongueGroup);
}

// ===== FLIES =====
function spawnFly() {
    if (flies.length >= MAX_FLIES) return;
    const flyGroup = new THREE.Group();
    // Body
    const bodyMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.06, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4 })
    );
    flyGroup.add(bodyMesh);

    // Wings
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xccddff, transparent: true, opacity: 0.4, side: THREE.DoubleSide });
    [-1, 1].forEach(s => {
        const wing = new THREE.Mesh(new THREE.CircleGeometry(0.06, 8), wingMat);
        wing.position.set(s * 0.05, 0.04, 0);
        wing.rotation.x = -0.3;
        wing.rotation.z = s * 0.5;
        wing.userData.side = s;
        flyGroup.add(wing);
    });

    // Hitbox (invisible, larger for easier clicking)
    const hitbox = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
    );
    hitbox.userData.isFlyHitbox = true;
    hitbox.userData.flyGroup = flyGroup;
    flyGroup.add(hitbox);

    // Random spawn position around gecko (safe zone radius of 5)
    const angle = Math.random() * Math.PI * 2;
    const r = 5 + Math.random() * 5;
    const y = Math.random() * 4 - 0.5;
    flyGroup.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r * 0.5 + 2);

    flyGroup.userData.velocity = new THREE.Vector3();
    flyGroup.userData.phase = Math.random() * Math.PI * 2;
    flyGroup.userData.speed = 0.75 + Math.random() * 0.75 * difficulty;
    flyGroup.userData.alive = true;

    scene.add(flyGroup);
    flies.push(flyGroup);
}

function updateFlies(dt, time) {
    flies.forEach(fly => {
        if (!fly.userData.alive) return;
        const p = fly.userData.phase;
        const s = fly.userData.speed;

        // Buzzing movement - reduced speed
        fly.position.x += Math.sin(time * 8 + p) * s * dt * 1.25;
        fly.position.y += Math.cos(time * 10 + p * 1.3) * s * dt * 1.0;
        fly.position.z += Math.sin(time * 7 + p * 0.7) * s * dt * 0.75;

        // Keep in bounds
        fly.position.x = THREE.MathUtils.clamp(fly.position.x, -10, 10);
        fly.position.y = THREE.MathUtils.clamp(fly.position.y, -1.0, 5);
        fly.position.z = THREE.MathUtils.clamp(fly.position.z, -3, 8);

        // Wing flapping
        fly.children.forEach(c => {
            if (c.userData.side) {
                c.rotation.z = c.userData.side * (0.5 + Math.sin(time * 30 + p) * 0.4);
            }
        });
    });
}

function removeFly(flyGroup) {
    flyGroup.userData.alive = false;
    scene.remove(flyGroup);
    flies = flies.filter(f => f !== flyGroup);
}

// ===== POWERUPS =====
function spawnButterfly() {
    if (powerups.length >= 2) return;
    const bGroup = new THREE.Group();
    
    // Type: multi (20%) or magnet (80%)
    const type = Math.random() > 0.8 ? 'multi' : 'magnet';
    const color = type === 'multi' ? 0xff3333 : 0x3388ff;

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.15, 4, 8), new THREE.MeshStandardMaterial({color: 0x111111}));
    body.rotation.x = Math.PI / 2;
    bGroup.add(body);

    const wingMat = new THREE.MeshStandardMaterial({ color: color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.5 });
    
    [-1, 1].forEach(s => {
        const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.25), wingMat);
        wing.position.set(s * 0.15, 0.05, 0);
        wing.userData.side = s;
        bGroup.add(wing);
    });

    const hitbox = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.userData.isFlyHitbox = true;
    hitbox.userData.flyGroup = bGroup;
    bGroup.add(hitbox);

    const angle = Math.random() * Math.PI * 2;
    const r = 6 + Math.random() * 3;
    const y = Math.random() * 3;
    bGroup.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r * 0.5 + 2);

    bGroup.userData.type = type;
    bGroup.userData.alive = true;
    bGroup.userData.phase = Math.random() * Math.PI * 2;
    
    scene.add(bGroup);
    powerups.push(bGroup);
}

function updatePowerups(dt, time) {
    powerups.forEach(p => {
        if (!p.userData.alive) return;
        p.position.y += Math.sin(time * 2 + p.userData.phase) * dt * 0.5;
        p.position.x += Math.cos(time * 1.5 + p.userData.phase) * dt * 0.3;
        
        p.children.forEach(c => {
            if (c.userData.side) {
                c.rotation.z = c.userData.side * (0.3 + Math.sin(time * 15 + p.userData.phase) * 0.4);
            }
        });
    });
}

function storePowerup(type) {
    if (storedPowerups.includes(type)) {
        // Already have this powerup! Give huge bonus instead of overwriting
        score += 100;
        showCatchFeedback(new THREE.Vector3(0, 1, 0), "DOPPIO! +100");
        return;
    }

    let slot = storedPowerups.indexOf(null);
    if (slot === -1) {
        // Shift left if full
        storedPowerups[0] = storedPowerups[1];
        storedPowerups[1] = type;
    } else {
        storedPowerups[slot] = type;
    }
    updateInventoryUI();
}

function updateInventoryUI() {
    for (let i = 0; i < 2; i++) {
        const iconEl = document.getElementById(`slot-icon-${i}`);
        if (storedPowerups[i] === 'multi') iconEl.textContent = '👅';
        else if (storedPowerups[i] === 'magnet') iconEl.textContent = '🧲';
        else iconEl.textContent = '';
    }
}

function usePowerupSlot(slotIndex) {
    const type = storedPowerups[slotIndex];
    if (!type) return;
    
    if (type === 'multi') activateMultiTongue();
    else if (type === 'magnet') activateMagnet();
    
    storedPowerups[slotIndex] = null;
    updateInventoryUI();
}

function activateMagnet() {
    magnetActive = true;
    magnetTimer = 10;
    if (!magnetRing) {
        const ringGeo = new THREE.TorusGeometry(3.0, 0.1, 16, 32);
        const ringMat = new THREE.MeshBasicMaterial({color: 0x3388ff, transparent: true, opacity: 0.6});
        magnetRing = new THREE.Mesh(ringGeo, ringMat);
        magnetRing.rotation.x = Math.PI / 2;
        tongueTip.add(magnetRing);
    }
    magnetRing.visible = true;
}

function activateMultiTongue() {
    const start = new THREE.Vector3(0, -0.45, 1.55);
    geckoGroup.localToWorld(start);
    
    flies.forEach(fly => {
        if (!fly.userData.alive) return;
        
        const mat = new THREE.LineBasicMaterial({color: 0xff3333, linewidth: 3});
        const geo = new THREE.BufferGeometry().setFromPoints([start, fly.position.clone()]);
        const line = new THREE.Line(geo, mat);
        scene.add(line);
        multiTongues.push({mesh: line, life: 0.3});
        
        spawnCatchParticles(fly.position.clone());
        score += 15;
        fliesCaught++;
        fly.userData.alive = false;
        scene.remove(fly);
    });
    flies = [];
    document.getElementById('score-value').textContent = score;
    document.getElementById('flies-value').textContent = fliesCaught;
    playCatchSound();
}

// ===== PARTICLES =====
function spawnCatchParticles(pos) {
    for (let i = 0; i < 15; i++) {
        const p = new THREE.Mesh(
            new THREE.SphereGeometry(0.04 + Math.random() * 0.04, 6, 6),
            new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(0.2 + Math.random() * 0.15, 1, 0.5 + Math.random() * 0.3) })
        );
        p.position.copy(pos);
        p.userData.vel = new THREE.Vector3(
            (Math.random() - 0.5) * 4,
            Math.random() * 3,
            (Math.random() - 0.5) * 4
        );
        p.userData.life = 0.6 + Math.random() * 0.4;
        scene.add(p);
        particles.push(p);
    }
}

function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.userData.life -= dt;
        if (p.userData.life <= 0) {
            scene.remove(p);
            particles.splice(i, 1);
            continue;
        }
        p.position.add(p.userData.vel.clone().multiplyScalar(dt));
        p.userData.vel.y -= 5 * dt;
        const s = p.userData.life;
        p.scale.setScalar(s);
        p.material.opacity = s;
        p.material.transparent = true;
    }
}

// ===== TONGUE MECHANICS =====
function shootTongue(targetFly, targetPoint) {
    if (isExtending || isRetracting) return;

    tongueTarget = targetFly;
    tongueTargetPoint.copy(targetPoint);
    tongueProgress = 0;
    isExtending = true;
    tongueGroup.visible = true;

    // Mouth world position
    mouthPos.set(0, -0.45, 1.55);
    geckoGroup.localToWorld(mouthPos);
    
    // Reset combo if we missed
    if (!targetFly) {
        combo = 0;
    }
}

function updateTongue(dt) {
    if (!isExtending && !isRetracting) return;

    const start = new THREE.Vector3(0, -0.45, 1.55);
    geckoGroup.localToWorld(start);

    let targetPos = (tongueTarget && tongueTarget.userData.alive) ? tongueTarget.position.clone() : tongueTargetPoint.clone();

    // Enforce max tongue length
    const distToTarget = start.distanceTo(targetPos);
    if (distToTarget > MAX_TONGUE_LENGTH) {
        const dir = targetPos.clone().sub(start).normalize();
        targetPos.copy(start).add(dir.multiplyScalar(MAX_TONGUE_LENGTH));
        tongueTarget = null; // Missed because it flew too far away!
    }

    if (isExtending) {
        tongueProgress += dt * TONGUE_SPEED;
        if (tongueProgress >= 1) {
            tongueProgress = 1;
            isExtending = false;
            isRetracting = true;
            // Catch the fly!
            if (tongueTarget && tongueTarget.userData.alive) {
                catchFly(tongueTarget);
            }
        }
    } else if (isRetracting) {
        tongueProgress -= dt * TONGUE_SPEED * 1.3;
        if (tongueProgress <= 0) {
            tongueProgress = 0;
            isRetracting = false;
            tongueGroup.visible = false;
            tongueTarget = null;
            return;
        }
    }

    // Smooth easing
    const eased = isExtending
        ? 1 - Math.pow(1 - tongueProgress, 3)
        : tongueProgress * tongueProgress;

    const currentEnd = new THREE.Vector3().lerpVectors(start, targetPos, eased);
    const dir = new THREE.Vector3().subVectors(currentEnd, start);
    const len = dir.length();

    if (len < 0.01) return;

    // Position tongue
    tongueGroup.position.copy(start);
    tongueGroup.lookAt(currentEnd);
    tongueGroup.rotateX(Math.PI / 2);

    tongue.scale.set(1, len, 1);
    tongueTip.position.set(0, len, 0);
}

function catchFly(flyGroup) {
    if (flyGroup.userData.type) {
        // Butterfly logic
        storePowerup(flyGroup.userData.type);
        spawnCatchParticles(flyGroup.position.clone());
        flyGroup.userData.alive = false;
        scene.remove(flyGroup);
        powerups = powerups.filter(p => p !== flyGroup);
        
        score += 50;
        document.getElementById('score-value').textContent = score;
        showCatchFeedback(flyGroup.position, "+50!");
        playCatchSound();
        
        if (tongueTarget === flyGroup) tongueTarget = null;
        return;
    }

    spawnCatchParticles(flyGroup.position.clone());
    removeFly(flyGroup);

    const oldScore = score;
    score += 10 * Math.max(1, combo);
    fliesCaught++;
    combo++;
    comboTimer = 2;

    document.getElementById('score-value').textContent = score;
    document.getElementById('flies-value').textContent = fliesCaught;

    if (combo > 1) {
        const ce = document.getElementById('combo-value');
        ce.textContent = `COMBO x${combo}!`;
        ce.style.opacity = '1';
        setTimeout(() => { ce.style.opacity = '0'; }, 800);
    }

    showCatchFeedback(flyGroup.position);
    
    // Encouragement messages
    if (Math.floor(score / 50) > Math.floor(oldScore / 50) || combo === 5) {
        const msgs = ["FANTASTICO!", "CHE MIRA!", "GECO SUPREMO!", "STRAGE!", "INCREDIBILE!"];
        showEncouragement(msgs[Math.floor(Math.random() * msgs.length)]);
    }
    
    updateEnvironment(score);

    // Difficulty
    difficulty = 1 + Math.floor(fliesCaught / 5) * 0.2;

    // Sound
    playCatchSound();
}

function showEncouragement(text) {
    const el = document.getElementById('encouragement-msg');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 2000);
}

const envColors = {
    night: { bg: new THREE.Color(0x0a1a0a), fog: new THREE.Color(0x0a1a0a), dir: new THREE.Color(0xffeedd) },
    dawn: { bg: new THREE.Color(0x2a1a20), fog: new THREE.Color(0x3a1a20), dir: new THREE.Color(0xffaa55) },
    day: { bg: new THREE.Color(0x4a7a9a), fog: new THREE.Color(0x6a9aca), dir: new THREE.Color(0xffffff) }
};

function updateEnvironment(currentScore) {
    let targetPhase = 0;
    if (currentScore >= 150) targetPhase = 1;
    if (currentScore >= 300) targetPhase = 2;
    envPhase = targetPhase;
}

function showCatchFeedback(worldPos, customText) {
    const v = worldPos.clone().project(camera);
    const el = document.getElementById('catch-feedback');
    el.style.left = ((v.x + 1) / 2 * window.innerWidth) + 'px';
    el.style.top = ((-v.y + 1) / 2 * window.innerHeight) + 'px';
    el.textContent = customText || `+${10 * Math.max(1, combo)}`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 600);
}

// ===== SOUND =====
let audioCtx;
function playCatchSound() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.frequency.setValueAtTime(600, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime + 0.08);
    osc.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.2);
}

// ===== INPUT =====
function triggerShoot(clientX, clientY) {
    if (!gameStarted) return;
    if (isExtending || isRetracting) return;

    mouse.x = (clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const hitboxes = [];
    flies.forEach(f => {
        f.children.forEach(c => {
            if (c.userData.isFlyHitbox) hitboxes.push(c);
        });
    });
    powerups.forEach(p => {
        p.children.forEach(c => {
            if (c.userData.isFlyHitbox) hitboxes.push(c);
        });
    });

    const hits = raycaster.intersectObjects(hitboxes);
    let targetFly = null;
    let targetPoint = new THREE.Vector3();

    if (hits.length > 0) {
        const flyGroup = hits[0].object.userData.flyGroup;
        if (flyGroup && flyGroup.userData.alive) {
            targetFly = flyGroup;
            targetPoint.copy(flyGroup.position);
        }
    } else {
        // Calculate a miss point along the ray
        raycaster.ray.at(10, targetPoint); 
    }
    
    shootTongue(targetFly, targetPoint);
}

function onMouseMove(e) {
    if (!gameStarted || !geckoGroup) return;
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

    // Eyes follow mouse
    const target = new THREE.Vector3(mouse.x * 5, mouse.y * 3 + 1, 8);
    if (geckoGroup.userData.pupils) {
        geckoGroup.userData.pupils.forEach((pupil, i) => {
            const baseX = (i === 0 ? -0.5 : 0.5);
            const dir = target.clone().sub(pupil.parent.localToWorld(new THREE.Vector3(baseX, 0.52, 1.12))).normalize();
            pupil.position.x = baseX + dir.x * 0.06;
            pupil.position.y = 0.52 + dir.y * 0.04;
        });
    }
}

function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    
    // Mobile/Portrait support
    if (camera.aspect < 1) {
        camera.position.set(0, 5, 18);
        camera.fov = 70;
    } else {
        camera.position.set(0, 3, 11);
        camera.fov = 55;
    }
    
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function startGame() {
    gameStarted = true;
    document.getElementById('start-screen').style.display = 'none';
}

// ===== ANIMATE =====
function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const time = clock.getElapsedTime();

    if (gameStarted) {
        // Spawn flies
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
            spawnFly();
            spawnTimer = FLY_SPAWN_INTERVAL / difficulty;
        }

        // Combo timer
        if (comboTimer > 0) {
            comboTimer -= dt;
            if (comboTimer <= 0) combo = 0;
        }
        
        butterflySpawnTimer -= dt;
        if (butterflySpawnTimer <= 0) {
            spawnButterfly();
            butterflySpawnTimer = 10 + Math.random() * 10;
        }

        updateFlies(dt, time);
        updatePowerups(dt, time);
        updateTongue(dt);
        updateParticles(dt);
        
        for (let i = multiTongues.length - 1; i >= 0; i--) {
            multiTongues[i].life -= dt;
            if (multiTongues[i].life <= 0) {
                scene.remove(multiTongues[i].mesh);
                multiTongues.splice(i, 1);
            }
        }

        if (magnetActive) {
            magnetTimer -= dt;
            if (magnetTimer <= 0) {
                magnetActive = false;
                if (magnetRing) magnetRing.visible = false;
            }
            
            if (isExtending || isRetracting) {
                const tipPos = new THREE.Vector3();
                tongueTip.getWorldPosition(tipPos);
                
                flies.forEach(fly => {
                    if (!fly.userData.alive) return;
                    const d = fly.position.distanceTo(tipPos);
                    if (d < 4.0) { // Large catch radius
                        const pull = tipPos.clone().sub(fly.position).normalize().multiplyScalar(dt * 150);
                        fly.position.add(pull);
                        if (d < 1.0) catchFly(fly); // Generous catch distance
                    }
                });
                
                powerups.forEach(p => {
                    if (!p.userData.alive) return;
                    const d = p.position.distanceTo(tipPos);
                    if (d < 4.0) {
                        const pull = tipPos.clone().sub(p.position).normalize().multiplyScalar(dt * 150);
                        p.position.add(pull);
                        if (d < 1.0) catchFly(p);
                    }
                });
            }
        }
    }

    // Gecko breathing/idle animation
    if (geckoGroup) {
        geckoGroup.position.y = -0.5 + Math.sin(time * 1.5) * 0.05;
        geckoGroup.children.forEach(c => {
            if (c.userData.isBelly) {
                c.scale.set(1.0, 0.55 + Math.sin(time * 3) * 0.05, 1.4);
            }
        });
    }

    // Environment interpolation
    let targetEnv = envColors.night;
    if (envPhase === 1) targetEnv = envColors.dawn;
    if (envPhase === 2) targetEnv = envColors.day;
    
    scene.background.lerp(targetEnv.bg, dt * 0.5);
    scene.fog.color.lerp(targetEnv.fog, dt * 0.5);
    scene.children.forEach(c => {
        if (c.isDirectionalLight) c.color.lerp(targetEnv.dir, dt * 0.5);
    });

    // Animate background fireflies
    scene.children.forEach(c => {
        if (c.userData.type === 'fireflies') {
            const pos = c.geometry.attributes.position;
            for (let i = 0; i < pos.count; i++) {
                pos.setY(i, pos.getY(i) + Math.sin(time * 0.5 + i) * 0.003);
                pos.setX(i, pos.getX(i) + Math.cos(time * 0.3 + i * 0.5) * 0.002);
            }
            pos.needsUpdate = true;
            c.material.opacity = 0.3 + Math.sin(time * 2) * 0.2;
        }
    });

    renderer.render(scene, camera);
}

// Start
init();
