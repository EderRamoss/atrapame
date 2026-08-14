const scoreEl = document.getElementById('score');
const timeEl = document.getElementById('time');
const recordEl = document.getElementById('record');
const playBtn = document.getElementById('playBtn');
const restartBtn = document.getElementById('restartBtn');
const finalScoreEl = document.getElementById('finalScore');
const finalRecordEl = document.getElementById('finalRecord');
const resultScreen = document.getElementById('resultScreen');
const gameArea = document.getElementById('gameArea');
const targetsContainer = document.getElementById('targets');

let score = 0;
const DEFAULT_TIME = parseInt(timeEl.textContent, 10) || 30;
let timeLeft = DEFAULT_TIME;
let timerId = null;
let moverId = null;

let record = parseInt(localStorage.getItem('atrapame_record') || '0', 10);
recordEl.textContent = record;

// Current difficulty state
let currCount = 0;
let currInterval = 900;
let currSize = 60;

function updateDisplays() {
	scoreEl.textContent = score;
	timeEl.textContent = timeLeft;
	// urgent animation
	if (timeLeft <= 5) timeEl.classList.add('urgent'); else timeEl.classList.remove('urgent');
}

function getSettingsForScore(s) {
	// Level mapping by points: 0-5 Level1, 6-10 Level2, 11-20 Level3, 21+ Level4
	if (s >= 21) return { count: 9, interval: 400, size: 42 };
	if (s >= 11) return { count: 7, interval: 550, size: 48 };
	if (s >= 6) return { count: 5, interval: 750, size: 54 };
	return { count: 3, interval: 1000, size: 60 };
}

function getIntervalForScore(s) {
	if (s >= 18) return 300;
	if (s >= 13) return 400;
	if (s >= 8) return 550;
	if (s >= 4) return 700;
	return 900;
}

function clearTargets() {
	while (targetsContainer.firstChild) targetsContainer.removeChild(targetsContainer.firstChild);
}

function createTargets(count, size) {
	clearTargets();
	// choose a random index to be the correct red target
	const correctIndex = Math.floor(Math.random() * count);
	const falseColors = ['#4ade80','#60a5fa','#f59e0b','#a78bfa','#34d399'];

	for (let i = 0; i < count; i++) {
		const el = document.createElement('div');
		el.className = 'target';
		el.style.width = size + 'px';
		el.style.height = size + 'px';
		el.style.borderRadius = '50%';
		el.style.position = 'absolute';
		el.dataset.correct = (i === correctIndex) ? 'true' : 'false';

		if (i === correctIndex) {
			el.style.background = 'radial-gradient(circle at 35% 30%, #ff8b8b, #ff3b3b)';
			el.style.boxShadow = '0 8px 22px rgba(255,59,59,0.18)';
			// mark with emoji
			el.textContent = '🎯';
			el.style.fontSize = Math.round(size * 0.45) + 'px';
			el.style.lineHeight = '1';
		} else {
			const c = falseColors[i % falseColors.length];
			el.style.background = `radial-gradient(circle at 35% 30%, ${c}, ${shadeColor(c,-18)})`;
			el.style.boxShadow = '0 6px 16px rgba(16,24,40,0.08)';
		}

		el.addEventListener('click', (ev) => {
			// Prevent the click from bubbling to the gameArea (which penalizes)
			ev.stopPropagation();
			if (timeLeft <= 0) return;
			// Any circle click gives +1
			score += 1;
			showFloat('+1', ev.clientX, ev.clientY, true);
			if (score < 0) score = 0;
			updateDisplays();
			// Move only this clicked element immediately to a new random position
			const sizeNow = el.offsetWidth || parseInt(el.style.width, 10) || currSize;
			const pos = randomPosFor(sizeNow);
			el.style.left = pos.x + 'px';
			el.style.top = pos.y + 'px';
			resetInactivityTimer();
			// check difficulty change (may adjust interval/count)
			ensureDifficulty();
		});

		targetsContainer.appendChild(el);
	}
	// initial placement (non-overlapping)
	placeTargetsNonOverlapping(size);
}

function shadeColor(hex, percent) {
	// hex like #rrggbb
	const h = hex.replace('#','');
	const r = parseInt(h.substring(0,2),16);
	const g = parseInt(h.substring(2,4),16);
	const b = parseInt(h.substring(4,6),16);
	const p = percent/100;
	const nr = Math.min(255, Math.max(0, Math.round(r + (p * 255))));
	const ng = Math.min(255, Math.max(0, Math.round(g + (p * 255))));
	const nb = Math.min(255, Math.max(0, Math.round(b + (p * 255))));
	return `rgb(${nr},${ng},${nb})`;
}

function randomPosFor(size) {
	const areaRect = gameArea.getBoundingClientRect();
	const maxX = Math.max(0, areaRect.width - size);
	const maxY = Math.max(0, areaRect.height - size);
	const x = Math.floor(Math.random() * (maxX + 1));
	const y = Math.floor(Math.random() * (maxY + 1));
	return { x, y };
}

function moveTargets() {
	const targets = Array.from(targetsContainer.querySelectorAll('.target'));
	// compute new non-overlapping positions for current sizes
	const size = currSize;
	const positions = computeNonOverlappingPositions(targets.length, size);
	targets.forEach((t, idx) => {
		const pos = positions[idx] || randomPosFor(size);
		t.style.left = pos.x + 'px';
		t.style.top = pos.y + 'px';
	});
}

// compute positions ensuring no overlap (rectangle simple check)
function computeNonOverlappingPositions(count, size) {
	const areaRect = gameArea.getBoundingClientRect();
	const maxX = Math.max(0, areaRect.width - size);
	const maxY = Math.max(0, areaRect.height - size);
	const placed = [];
	const padding = 8; // minimum gap
	const attemptsLimit = 300;

	for (let i = 0; i < count; i++) {
		let placedPos = null;
		for (let a = 0; a < attemptsLimit; a++) {
			const x = Math.floor(Math.random() * (maxX + 1));
			const y = Math.floor(Math.random() * (maxY + 1));
			const rect = { x, y, w: size, h: size };
			let ok = true;
			for (const p of placed) {
				if (rectsOverlap(rect, p, padding)) { ok = false; break; }
			}
			if (ok) { placedPos = { x, y }; placed.push(rect); break; }
		}
		if (!placedPos) {
			// fallback: place anyway at random
			placedPos = { x: Math.floor(Math.random() * (maxX + 1)), y: Math.floor(Math.random() * (maxY + 1)) };
			placed.push({ x: placedPos.x, y: placedPos.y, w: size, h: size });
		}
	}
	return placed.map(p => ({ x: p.x, y: p.y }));
}

function rectsOverlap(a, b, padding) {
	return !(a.x + a.w + padding <= b.x || b.x + b.w + padding <= a.x || a.y + a.h + padding <= b.y || b.y + b.h + padding <= a.y);
}

function placeTargetsNonOverlapping(size) {
	const targets = Array.from(targetsContainer.querySelectorAll('.target'));
	const positions = computeNonOverlappingPositions(targets.length, size);
	targets.forEach((t, idx) => {
		const pos = positions[idx] || { x: 0, y: 0 };
		t.style.left = pos.x + 'px';
		t.style.top = pos.y + 'px';
	});
}

function showFloat(text, clientX, clientY, positive) {
	const rect = gameArea.getBoundingClientRect();
	const el = document.createElement('div');
	el.className = 'hit-float';
	el.textContent = text;
	el.style.left = (clientX - rect.left) + 'px';
	el.style.top = (clientY - rect.top - 8) + 'px';
	el.style.color = positive ? '#0f5132' : '#7f1d1d';
	targetsContainer.appendChild(el);
	setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 800);
}

function ensureDifficulty() {
	const settings = getSettingsForScore(score);
	const newInterval = getIntervalForScore(score);
	let recreated = false;
	if (settings.count !== currCount || settings.size !== currSize) {
		currCount = settings.count;
		currSize = settings.size;
		// recreate targets with new size/count
		createTargets(currCount, currSize);
		recreated = true;
	}
	if (newInterval !== currInterval || recreated) {
		currInterval = newInterval;
		restartMover();
	}
}

function restartMover() {
	if (moverId) clearInterval(moverId);
	moverId = setInterval(() => { moveTargets(); }, currInterval);
	resetInactivityTimer();
}

let inactivityTimerId = null;
function resetInactivityTimer() {
	if (inactivityTimerId) clearTimeout(inactivityTimerId);
	const delay = getInactivityDelay(score);
	inactivityTimerId = setTimeout(() => { moveTargets(); resetInactivityTimer(); }, delay);
}

function getInactivityDelay(s) {
	// decrease delay as score increases, minimum 800ms
	return Math.max(800, 2500 - (s * 80));
}

function startGame() {
	score = 0;
	timeLeft = DEFAULT_TIME;
	updateDisplays();
	resultScreen.classList.add('hidden');
	playBtn.disabled = true;

	// initial difficulty and targets
	const s = getSettingsForScore(score);
	currCount = s.count; currSize = s.size; currInterval = getIntervalForScore(score);
	createTargets(currCount, currSize);
	restartMover();

	resetInactivityTimer();

	timerId = setInterval(() => {
		timeLeft -= 1;
		updateDisplays();
		if (timeLeft <= 0) endGame();
	}, 1000);
}

function endGame() {
	if (timerId) { clearInterval(timerId); timerId = null; }
	if (moverId) { clearInterval(moverId); moverId = null; }
	if (inactivityTimerId) { clearTimeout(inactivityTimerId); inactivityTimerId = null; }
	playBtn.disabled = false;

	// update record
	if (score > record) {
		record = score;
		localStorage.setItem('atrapame_record', String(record));
		recordEl.textContent = record;
	}

	finalScoreEl.textContent = score;
	finalRecordEl.textContent = record;
	resultScreen.classList.remove('hidden');
}

playBtn.addEventListener('click', startGame);
restartBtn.addEventListener('click', () => {
	resultScreen.classList.add('hidden');
	startGame();
});

// Penalize clicks inside gameArea that are not on targets
gameArea.addEventListener('click', (ev) => {
	if (timeLeft <= 0) return;
	// if click landed on a target element, ignore (target handler stops propagation)
	// otherwise penalize
	score = Math.max(0, score - 1);
	showFloat('-1', ev.clientX, ev.clientY, false);
	updateDisplays();
	ensureDifficulty();
});

// reposition targets on resize to keep them inside area
window.addEventListener('resize', () => { moveTargets(); });

// initial setup: ensure container exists
window.addEventListener('load', () => {
	targetsContainer.style.position = 'relative';
	// place small initial set so it doesn't look empty
	const s = getSettingsForScore(score);
	currCount = s.count; currSize = s.size; currInterval = getIntervalForScore(score);
	createTargets(currCount, currSize);
});


