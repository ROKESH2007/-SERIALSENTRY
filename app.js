const TARGET_SCORE = 9;
const POLY = 0x71; // CRC-8 polynomial x^8 + x^6 + x^5 + x^4 + 1, without x^8 term
let level = "parity";
let sentryScore = 0;
let hackerScore = 0;
let round = 1;
let currentRound = null;
let busy = false;
let decided = false;

const $ = (id) => document.getElementById(id);

function bitsToNumber(bits) {
  return parseInt(bits, 2);
}
function numberToBits(value, length = 8) {
  return value.toString(2).padStart(length, "0").slice(-length);
}
function crc8(bits) {
  // MSB-first CRC-8, init=0, xorout=0.
  let crc = 0;
  for (const bit of bits) {
    const input = Number(bit);
    const top = (crc >> 7) & 1;
    crc = ((crc << 1) & 0xff);
    if ((top ^ input) === 1) crc ^= POLY;
  }
  return numberToBits(crc, 8);
}
function parityBit(bits) {
  return bits.split("").reduce((sum, bit) => sum ^ Number(bit), 0).toString();
}
function countOnes(bits) {
  return bits.split("").filter(bit => bit === "1").length;
}
function randomInt(max) {
  return Math.floor(Math.random() * max);
}
function shuffle(array) {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}
function updateScores() {
  $("sentryScore").textContent = String(sentryScore).padStart(2, "0");
  $("hackerScore").textContent = String(hackerScore).padStart(2, "0");
  $("roundNumber").textContent = String(round).padStart(2, "0");
}
function setLevel(nextLevel) {
  if (busy || currentRound && !decided) {
    showToast("Finish the current round before changing level.");
    return;
  }
  level = nextLevel;
  $("parityMode").classList.toggle("active", level === "parity");
  $("crcMode").classList.toggle("active", level === "crc");
  $("levelBadge").textContent = level === "parity" ? "PARITY LEVEL" : "PARITY + CRC";
  resetRoundDisplay();
}
function resetRoundDisplay() {
  currentRound = null;
  decided = false;
  $("bitTrack").innerHTML = '<span class="bit-placeholder">Frame bits will appear here after SEND</span>';
  $("progressFill").style.width = "0%";
  $("progressText").textContent = "0 / 17 BITS";
  $("transmissionMeta").textContent = "READY TO SEND";
  $("traveller").style.opacity = "0";
  $("flipCount").textContent = "—";
  $("lineStatus").textContent = "IDLE";
  $("hackerState").textContent = "Waiting for transmission…";
  $("intrusionPill").textContent = "STANDBY";
  $("parityResult").textContent = "WAITING";
  $("parityResult").className = "check-result waiting";
  $("crcResult").textContent = "WAITING";
  $("crcResult").className = "check-result waiting";
  $("rejectBtn").disabled = true;
  $("acceptBtn").disabled = true;
  $("decisionHint").textContent = "Send a frame to begin. Then inspect the receiver checks and make your decision.";
  $("reportState").innerHTML = '<div class="report-icon">◎</div><b>AWAITING FRAME</b><p>Start a transmission to see the round report.</p>';
  $("reportDetails").innerHTML = '<div><span>Original data</span><b>—</b></div><div><span>Received data</span><b>—</b></div><div><span>Original CRC</span><b>—</b></div><div><span>Received CRC</span><b>—</b></div><div><span>Actual corruption</span><b>—</b></div>';
  $("sendBtn").disabled = false;
}
function makeCorruption(frame) {
  // Solo-mode computer hacker: mostly clean or one/two-bit attacks.
  // The parity-only level includes two-data-bit and CRC-field attacks to demonstrate parity limitations.
  let count;
  const roll = Math.random();
  if (roll < 0.20) count = 0;
  else if (roll < 0.65) count = 1;
  else if (roll < 0.92) count = 2;
  else count = 3;

  let candidates = [];
  if (level === "parity") {
    // Occasionally target CRC bits: parity-only mode deliberately does not protect the CRC field.
    if (count === 1 && Math.random() < 0.30) candidates = Array.from({length: 8}, (_, i) => 8 + i);
    else if (count === 2) candidates = shuffle(Array.from({length: 8}, (_, i) => i)).slice(0, 2);
    else candidates = shuffle(Array.from({length: 17}, (_, i) => i)).slice(0, count);
  } else {
    candidates = shuffle(Array.from({length: 17}, (_, i) => i)).slice(0, count);
  }
  let corrupted = frame.split("");
  candidates.forEach(index => corrupted[index] = corrupted[index] === "0" ? "1" : "0");
  return { received: corrupted.join(""), flipped: candidates.sort((a,b)=>a-b) };
}
function renderBits(frame, flipped) {
  const track = $("bitTrack");
  track.innerHTML = "";
  frame.split("").forEach((bit, index) => {
    const cell = document.createElement("div");
    const type = index < 8 ? "data" : index < 16 ? "crc" : "parity";
    cell.className = `bit-cell ${type}${flipped.includes(index) ? " flipped" : ""}`;
    cell.innerHTML = `<span class="bit-index">${index + 1}</span>${bit}`;
    cell.title = `${type.toUpperCase()} bit ${index + 1}${flipped.includes(index) ? " — flipped by Hacker" : ""}`;
    track.appendChild(cell);
  });
}
function animateTransmission(frame, flipped) {
  return new Promise(resolve => {
    renderBits(frame, flipped);
    let index = 0;
    $("traveller").style.opacity = "1";
    $("transmissionMeta").textContent = "TRANSMITTING…";
    $("lineStatus").textContent = "ACTIVE";
    const cells = [...$("bitTrack").children];
    const timer = setInterval(() => {
      if (index >= 17) {
        clearInterval(timer);
        $("traveller").style.opacity = "0";
        $("progressFill").style.width = "100%";
        $("progressText").textContent = "17 / 17 BITS";
        $("transmissionMeta").textContent = "FRAME RECEIVED";
        $("lineStatus").textContent = "RECEIVED";
        resolve();
        return;
      }
      const pct = ((index + 1) / 17) * 100;
      $("progressFill").style.width = `${pct}%`;
      $("progressText").textContent = `${index + 1} / 17 BITS`;
      $("traveller").style.left = `${(index / 16) * 100}%`;
      $("traveller").textContent = frame[index];
      cells[index].style.boxShadow = "0 0 12px #41d9e855";
      setTimeout(() => { if (cells[index]) cells[index].style.boxShadow = ""; }, 130);
      index++;
    }, 180);
  });
}
function calculateChecks(receivedFrame) {
  const receivedData = receivedFrame.slice(0, 8);
  const receivedCrc = receivedFrame.slice(8, 16);
  const receivedParity = receivedFrame[16];
  const parityPass = parityBit(receivedData) === receivedParity;
  const calculatedCrc = crc8(receivedData);
  const crcPass = calculatedCrc === receivedCrc;
  const crcUsed = level === "crc";
  const detected = !parityPass || (crcUsed && !crcPass);
  return { receivedData, receivedCrc, receivedParity, parityPass, calculatedCrc, crcPass, crcUsed, detected };
}
function setCheck(el, pass, unused = false) {
  if (unused) {
    el.textContent = "NOT USED";
    el.className = "check-result na";
  } else {
    el.textContent = pass ? "PASS" : "ERROR";
    el.className = `check-result ${pass ? "pass" : "fail"}`;
  }
}
function updateReport(roundData, checks) {
  const isCorrupt = roundData.flipped.length > 0;
  $("reportDetails").innerHTML = `
    <div><span>Original data</span><b>${roundData.data}</b></div>
    <div><span>Received data</span><b>${checks.receivedData}</b></div>
    <div><span>Original CRC</span><b>${roundData.crc}</b></div>
    <div><span>Received CRC</span><b>${checks.receivedCrc}</b></div>
    <div><span>Actual corruption</span><b>${isCorrupt ? roundData.flipped.length + " bit(s)" : "None"}</b></div>`;
}
async function sendFrame() {
  if (busy || currentRound && !decided) {
    showToast("Make your decision for the current frame first.");
    return;
  }
  const data = $("dataInput").value.trim();
  if (!/^[01]{8}$/.test(data)) {
    showToast("Enter exactly 8 binary digits (0 or 1).");
    $("dataInput").focus();
    return;
  }
  busy = true;
  $("sendBtn").disabled = true;
  $("rejectBtn").disabled = true;
  $("acceptBtn").disabled = true;
  $("decisionHint").textContent = "The computer is preparing the transmission…";
  const crc = crc8(data);
  const parity = parityBit(data);
  const originalFrame = data + crc + parity;
  const attack = makeCorruption(originalFrame);
  currentRound = { data, crc, parity, originalFrame, received: attack.received, flipped: attack.flipped };
  decided = false;
  $("flipCount").textContent = String(attack.flipped.length);
  $("hackerState").textContent = attack.flipped.length ? "Interference injected into the line." : "No interference injected this round.";
  $("intrusionPill").textContent = attack.flipped.length ? "INTRUSION" : "NO ATTACK";
  $("intrusionPill").style.color = attack.flipped.length ? "#ff9aaa" : "#75e5b2";
  $("intrusionPill").style.borderColor = attack.flipped.length ? "#a84059" : "#2d8060";
  $("lineStatus").textContent = "SENDING";
  $("parityResult").textContent = "CHECKING";
  $("parityResult").className = "check-result waiting";
  $("crcResult").textContent = "CHECKING";
  $("crcResult").className = "check-result waiting";
  $("reportState").innerHTML = '<div class="report-icon">⌁</div><b>TRANSMISSION IN PROGRESS</b><p>17-bit frame is travelling across the serial link.</p>';
  await animateTransmission(attack.received, attack.flipped);
  const checks = calculateChecks(attack.received);
  currentRound.checks = checks;
  setCheck($("parityResult"), checks.parityPass);
  setCheck($("crcResult"), checks.crcPass, !checks.crcUsed);
  updateReport(currentRound, checks);
  const actualCorrupt = attack.flipped.length > 0;
  let headline, detail, icon;
  if (!actualCorrupt) {
    headline = "CLEAN FRAME";
    detail = "No bits were changed. Both checks pass. A clean frame does not award a point.";
    icon = "✓";
  } else if (checks.detected) {
    headline = "ERROR DETECTED";
    detail = "The receiver checks identified corruption. Flag the frame to score for the Sentry.";
    icon = "!";
  } else {
    headline = "ERROR NOT DETECTED";
    detail = "The frame was changed, but the selected detection level did not catch it. This round favours the Hacker.";
    icon = "⚠";
  }
  $("reportState").innerHTML = `<div class="report-icon">${icon}</div><b>${headline}</b><p>${detail}</p>`;
  $("decisionHint").textContent = "Based on the receiver results, choose whether to FLAG / REJECT or ACCEPT the frame.";
  $("rejectBtn").disabled = false;
  $("acceptBtn").disabled = false;
  busy = false;
  $("sendBtn").disabled = false;
}
function makeDecision(choice) {
  if (!currentRound || !currentRound.checks || decided) return;
  decided = true;
  const { checks } = currentRound;
  const corrupted = currentRound.flipped.length > 0;
  let message = "";
  if (!corrupted) {
    if (choice === "accept") {
      message = "Correct: clean frame accepted. No point this round.";
    } else {
      hackerScore++;
      message = "False alarm! The frame was clean. Hacker gets 1 point.";
    }
  } else if (checks.detected) {
    if (choice === "reject") {
      sentryScore++;
      message = "Excellent detection! Sentry gets 1 point.";
    } else {
      hackerScore++;
      message = "The checks found an error, but you accepted it. Hacker gets 1 point.";
    }
  } else {
    hackerScore++;
    message = "The error escaped the selected checks. Hacker gets 1 point.";
  }
  updateScores();
  $("rejectBtn").disabled = true;
  $("acceptBtn").disabled = true;
  $("decisionHint").textContent = message;
  const winner = sentryScore >= TARGET_SCORE ? "SENTRY" : hackerScore >= TARGET_SCORE ? "HACKER" : "";
  if (winner) {
    $("sendBtn").disabled = true;
    $("gameOverModal").classList.remove("hidden");
    $("winnerTitle").textContent = winner === "SENTRY" ? "You win, Sentry!" : "Hacker wins!";
    $("winnerText").textContent = winner === "SENTRY" ? "You reached 9 points and protected the data stream." : "The computer reached 9 points. Try the CRC level to catch more errors.";
    return;
  }
  round++;
  updateScores();
  $("sendBtn").textContent = "▶ NEXT ROUND";
  $("sendBtn").disabled = false;
}
function resetGame() {
  sentryScore = 0; hackerScore = 0; round = 1; busy = false; decided = false;
  $("sendBtn").textContent = "▶ SEND FRAME";
  $("gameOverModal").classList.add("hidden");
  updateScores();
  resetRoundDisplay();
}
$("parityMode").addEventListener("click", () => setLevel("parity"));
$("crcMode").addEventListener("click", () => setLevel("crc"));
$("sendBtn").addEventListener("click", sendFrame);
$("resetBtn").addEventListener("click", resetGame);
$("rejectBtn").addEventListener("click", () => makeDecision("reject"));
$("acceptBtn").addEventListener("click", () => makeDecision("accept"));
$("randomDataBtn").addEventListener("click", () => {
  $("dataInput").value = numberToBits(randomInt(256));
});
$("playAgainBtn").addEventListener("click", resetGame);
$("dataInput").addEventListener("input", event => {
  event.target.value = event.target.value.replace(/[^01]/g, "").slice(0, 8);
});
updateScores();
