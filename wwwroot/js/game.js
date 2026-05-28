import { CHARACTERS } from './characterSetup.js';

const connection = new signalR.HubConnectionBuilder()
    .withUrl("/gameHub")
    .build();

// --- PRELOAD IMAGES ---
const images = {
    tusk: new Image(),
    kaczynski: new Image(),
    cat: new Image() // Projectile
};
images.tusk.src = 'img/tusk.png';
images.kaczynski.src = 'img/kaczynski.png';
images.cat.src = 'img/cat.png';

// --- STATE ---
let myConnectionId = null;
let currentRoom = null;
let canvas, ctx;
let lastTime = 0;
let playing = false;

// Input tracking
const keys = { w: false, a: false, s: false, d: false, space: false, j: false };
let lastAttackTime = 0;

// Draw constants
const GROUND_Y = 600;
const GRAVITY = 0.8;

// --- DOM ELEMENTS ---
const uiContainer = document.getElementById('ui-container');
const gameContainer = document.getElementById('game-container');
const joinBtn = document.getElementById('joinBtn');
const playerNameInput = document.getElementById('playerName');
const roomCodeInput = document.getElementById('roomCode');
const statusMessage = document.getElementById('statusMessage');

// Cards
let selectedCharacterId = 'tusk';
document.querySelectorAll('.character-card').forEach(card => {
    card.addEventListener('click', () => {
        document.querySelectorAll('.character-card').forEach(c => c.classList.remove('active'));
        card.classList.add('active');
        selectedCharacterId = card.getAttribute('data-id');
    });
});

// Keyboard mapping
document.addEventListener('keydown', e => {
    if(!playing) return;
    const key = e.key.toLowerCase();
    if(key === 'w' || key === 'arrowup') keys.w = true;
    if(key === 'a' || key === 'arrowleft') keys.a = true;
    if(key === 's' || key === 'arrowdown') keys.s = true;
    if(key === 'd' || key === 'arrowright') keys.d = true;
    if(key === ' ' && !keys.space) {
        keys.space = true;
        jump();
    }
    if(key === 'j' || key === 'z') {
        attack();
    }
});
document.addEventListener('keyup', e => {
    if(!playing) return;
    const key = e.key.toLowerCase();
    if(key === 'w' || key === 'arrowup') keys.w = false;
    if(key === 'a' || key === 'arrowleft') keys.a = false;
    if(key === 's' || key === 'arrowdown') keys.s = false;
    if(key === 'd' || key === 'arrowright') keys.d = false;
    if(key === ' ') keys.space = false;
});

// Mouse mapping
document.addEventListener('mousedown', e => {
    if(!playing) return;
    if(e.button === 0) { // left button
        attack();
    }
});


// --- CONNECTION ---
joinBtn.addEventListener('click', async () => {
    const name = playerNameInput.value.trim() || 'Anonim';
    const room = roomCodeInput.value.trim();

    statusMessage.classList.remove('hidden');
    statusMessage.style.color = 'white';
    statusMessage.innerText = "Łączenie z serwerem...";

    try {
        await connection.start();
        await connection.invoke("JoinRoom", room, name, selectedCharacterId);
    } catch (err) {
        console.error(err);
        statusMessage.style.color = '#f87171';
        statusMessage.innerText = "Błąd połączenia z serwerem.";
    }
});

// --- SIGNALR HANDLERS ---
connection.on("WaitingForOpponent", (roomId, roomState) => {
    statusMessage.innerText = `Stworzono pokój: ${roomId}. Oczekuję na przeciwnika...`;
    roomCodeInput.value = roomId; // Pokaż łatwo do skopiowania
});

connection.on("GameStarted", (roomId, roomState) => {
    myConnectionId = connection.connectionId;
    currentRoom = roomState;
    // append our own local state physics
    Object.values(currentRoom.players).forEach(p => p.velocityY = 0);
    
    // UI Swap
    uiContainer.classList.add('hidden');
    gameContainer.classList.remove('hidden');
    document.getElementById('displayRoomId').innerText = roomId;
    document.getElementById('gameStatusText').innerText = "WALKA!";
    
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    
    updateHud();
    
    playing = true;
    requestAnimationFrame(gameLoop);
});

connection.on("PlayerMoved", (connId, x, y, isFacingRight) => {
    if(currentRoom && currentRoom.players[connId]) {
        currentRoom.players[connId].x = x;
        currentRoom.players[connId].y = y;
        currentRoom.players[connId].isFacingRight = isFacingRight;
    }
});

connection.on("PlayerAttacked", (connId) => {
     if(currentRoom && currentRoom.players[connId]) {
         const p = currentRoom.players[connId];
         p.isAttacking = true;
         setTimeout(() => p.isAttacking = false, 300); // Visual override purely
     }
});

connection.on("ProjectileSpawned", (proj) => {
    if(currentRoom) {
        currentRoom.projectiles.push(proj);
    }
});

connection.on("PlayerTookDamage", (connId, health) => {
    if(currentRoom && currentRoom.players[connId]) {
        currentRoom.players[connId].health = health;
        updateHud();
        
        // simple red flash effect
        currentRoom.players[connId].isTakingDamage = true;
        setTimeout(() => currentRoom.players[connId].isTakingDamage = false, 200);
    }
});

connection.on("GameOver", (winnerId) => {
    playing = false;
    const winnerName = currentRoom.players[winnerId].name;
    document.getElementById('gameStatusText').innerText = `KONIEC GRY! Wygrywa: ${winnerName}`;
    setTimeout(() => location.reload(), 5000);
});

// --- GAME LOGIC ---
function jump() {
    const me = currentRoom.players[myConnectionId];
    if(me.y >= GROUND_Y) {
        const charType = CHARACTERS[me.characterType];
        me.velocityY = charType.jumpPower;
    }
}

function attack() {
    const now = Date.now();
    const me = currentRoom.players[myConnectionId];
    const charType = CHARACTERS[me.characterType];

    if (now - lastAttackTime > charType.attackCooldown) {
        lastAttackTime = now;
        connection.invoke("PlayerAttack", currentRoom.roomId);

        // Client prediction: show attack immediately block
        me.isAttacking = true;
        setTimeout(() => me.isAttacking = false, 300);

        if (charType.weapon === 'baseball') {
            // Hitreg (server usually does this but doing simple client-side hit detection for prototype)
            const attackRange = 120; // Increased range
            const dirMultiplier = me.isFacingRight ? 1 : -1;
            const hitBox = {
                x: me.x + (dirMultiplier * charType.width/2) + (me.isFacingRight ? 0 : -attackRange),
                y: me.y - charType.height,
                w: attackRange,
                h: charType.height
            };

            for (const [id, enemy] of Object.entries(currentRoom.players)) {
                if (id !== myConnectionId) {
                    const eChar = CHARACTERS[enemy.characterType];
                    const eBox = {
                        x: enemy.x - eChar.width/2,
                        y: enemy.y - eChar.height,
                        w: eChar.width,
                        h: eChar.height
                    };
                    
                    if (isColliding(hitBox, eBox)) {
                        connection.invoke("TakeDamage", currentRoom.roomId, id, 10);
                    }
                }
            }
        } else if (charType.weapon === 'cat') {
            // Spawn Projectile
            const dirMultiplier = me.isFacingRight ? 1 : -1;
            const startX = me.x + (charType.width/2 + 20) * dirMultiplier;
            const startY = me.y - charType.height/2;
            const vX = 15 * dirMultiplier;
            const vY = -5; // arc
            
            connection.invoke("SpawnProjectile", currentRoom.roomId, startX, startY, vX, vY);
        }
    }
}

function updateHud() {
    const pIds = Object.keys(currentRoom.players);
    if(pIds.length >= 2) {
        const p1 = currentRoom.players[pIds[0]];
        const p2 = currentRoom.players[pIds[1]];
        document.getElementById('p1-name').innerText = p1.name;
        document.getElementById('p2-name').innerText = p2.name;
        document.getElementById('p1-health').style.width = `${p1.health}%`;
        document.getElementById('p2-health').style.width = `${p2.health}%`;
    }
}

function isColliding(rect1, rect2) {
    return rect1.x < rect2.x + rect2.w &&
           rect1.x + rect1.w > rect2.x &&
           rect1.y < rect2.y + rect2.h &&
           rect1.y + rect1.h > rect2.y;
}

// --- RENDER LOOP ---
function gameLoop(timestamp) {
    if (!playing) return;
    
    const deltaTime = timestamp - lastTime;
    lastTime = timestamp;

    updatePhysics();
    draw();

    requestAnimationFrame(gameLoop);
}

function updatePhysics() {
    const me = currentRoom.players[myConnectionId];
    const charType = CHARACTERS[me.characterType];
    
    // Movement
    if (keys.a) {
        me.x -= charType.speed;
        me.isFacingRight = false;
    }
    if (keys.d) {
        me.x += charType.speed;
        me.isFacingRight = true;
    }

    // Gravity
    me.velocityY += GRAVITY;
    me.y += me.velocityY;

    if (me.y >= GROUND_Y) {
        me.y = GROUND_Y;
        me.velocityY = 0;
    }
    
    // Bounds
    if (me.x < charType.width/2) me.x = charType.width/2;
    if (me.x > canvas.width - charType.width/2) me.x = canvas.width - charType.width/2;

    // Send to server
    if (keys.a || keys.d || Math.abs(me.velocityY) > 0) {
        connection.invoke("UpdatePosition", currentRoom.roomId, me.x, me.y, me.isFacingRight);
    }
    
    // Update projectiles
    if(currentRoom.projectiles) {
        for(let i=currentRoom.projectiles.length-1; i>=0; i--) {
            let proj = currentRoom.projectiles[i];
            proj.velocityY += GRAVITY * 0.4; // lighter gravity for cats
            proj.x += proj.velocityX;
            proj.y += proj.velocityY;
            
            // local hitreg checking only if WE own the projectile to prevent double hits
            if(proj.ownerConnectionId === myConnectionId) {
                 for (const [id, enemy] of Object.entries(currentRoom.players)) {
                     if (id !== myConnectionId) {
                         const eChar = CHARACTERS[enemy.characterType];
                         // distance check basic
                         if(Math.abs(proj.x - enemy.x) < eChar.width/2 && Math.abs(proj.y - (enemy.y - eChar.height/2)) < eChar.height/2) {
                             connection.invoke("TakeDamage", currentRoom.roomId, id, 15); // Cats deal more damage
                             currentRoom.projectiles.splice(i, 1); // remove
                             break;
                         }
                     }
                 }
            }
            
            // Ground despawn
            if(proj.y > GROUND_Y) {
                 currentRoom.projectiles.splice(i, 1);
            }
        }
    }
}

function draw() {
    // Clear
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Floor
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, GROUND_Y, canvas.width, canvas.height - GROUND_Y);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, GROUND_Y, canvas.width, 10);

    // Draw Players
    for (const [id, player] of Object.entries(currentRoom.players)) {
        const charDef = CHARACTERS[player.characterType];
        const isMe = id === myConnectionId;

        ctx.save();
        
        ctx.translate(player.x, player.y);
        if (!player.isFacingRight) {
            ctx.scale(-1, 1);
        }

        // Body
        ctx.fillStyle = player.isTakingDamage ? 'white' : charDef.color;
        
        let img = images[player.characterType];
        if (img && img.complete && img.naturalWidth > 0) {
            if (player.isTakingDamage) ctx.globalAlpha = 0.5;
            ctx.drawImage(img, -charDef.width/2, -charDef.height, charDef.width, charDef.height);
            ctx.globalAlpha = 1.0;
        } else {
            ctx.beginPath();
            // Drawing an oval-ish shape for character
            ctx.roundRect(-charDef.width/2, -charDef.height, charDef.width, charDef.height, [10]);
            ctx.fill();

            // Face / Eyes
            ctx.fillStyle = 'white';
            ctx.fillRect((charDef.width/2) - 15, -charDef.height + 15, 10, 10);
            ctx.fillStyle = 'black';
            ctx.fillRect((charDef.width/2) - 12, -charDef.height + 17, 4, 4);
        }
        
        // Name tag
        ctx.restore(); // reset scale so text isn't flipped
        ctx.fillStyle = isMe ? '#4ade80' : 'white';
        ctx.font = "bold 16px Outfit";
        ctx.textAlign = 'center';
        ctx.fillText(player.name, player.x, player.y - charDef.height - 15);
        
        // Draw Weapon
        ctx.save();
        ctx.translate(player.x, player.y - charDef.height/2);
        if(!player.isFacingRight) ctx.scale(-1, 1);
        
        if (charDef.weapon === 'baseball') {
            if (player.isAttacking) {
                // Swing baseball bat
                ctx.rotate(Math.PI / 4);
                ctx.fillStyle = '#8B4513'; // brown bat
                ctx.fillRect(10, -50, 10, 70); 
            } else {
                // Rest baseball bat
                ctx.rotate(-Math.PI / 6);
                ctx.fillStyle = '#8B4513';
                ctx.fillRect(10, -10, 8, 50); 
            }
        }
        ctx.restore();
    }
    
    // Draw Projectiles
    if(currentRoom.projectiles) {
        for(let proj of currentRoom.projectiles) {
            ctx.save();
            ctx.translate(proj.x, proj.y);
            // spin the cat based on velocity
            proj.rotation = (proj.rotation || 0) + proj.velocityX * 0.05;
            ctx.rotate(proj.rotation);
            
            // Draw Cat Projectile
            if (images.cat.complete && images.cat.naturalWidth > 0) {
                // scale cat image down a bit to match hitting box
                ctx.drawImage(images.cat, -20, -20, 40, 40);
            } else {
                ctx.fillStyle = '#52525b';
                ctx.beginPath();
                ctx.ellipse(0, 0, 15, 10, 0, 0, Math.PI * 2);
                ctx.fill();
                // Cat ears
                ctx.beginPath();
                ctx.moveTo(-10, -5);
                ctx.lineTo(-5, -15);
                ctx.lineTo(0, -8);
                ctx.fill();
            }
            
            ctx.restore();
        }
    }
}
