/* DriveQuizizz — Local Quizizz-style trainer for 600 Driver License Questions (CSGT 2025) */
"use strict";

const STORAGE_KEY = "lai_xe_600_quizizz_progress_v1";
const BROWSE_PAGE_SIZE = 60;

const CHAPTERS = [
  { id: 1, label: "Chương I", range: "Câu 1 – 180", title: "Quy định chung và quy tắc giao thông đường bộ" },
  { id: 2, label: "Chương II", range: "Câu 181 – 205", title: "Văn hóa giao thông, đạo đức người lái xe, kỹ năng PCCC và cứu hộ, cứu nạn" },
  { id: 3, label: "Chương III", range: "Câu 206 – 263", title: "Kỹ thuật lái xe" },
  { id: 4, label: "Chương IV", range: "Câu 264 – 300", title: "Cấu tạo và sửa chữa" },
  { id: 5, label: "Chương V", range: "Câu 301 – 485", title: "Báo hiệu đường bộ" },
  { id: 6, label: "Chương VI", range: "Câu 486 – 600", title: "Giải thế sa hình và kỹ năng xử lý tình huống giao thông" },
];

const EXAM_TIERS = {
  B: { label: "Hạng B", total: 30, pass: 27, minutes: 20, quotas: { 1: 9, 2: 1, 3: 3, 4: 2, 5: 9, 6: 6 } },
  C1: { label: "Hạng C1", total: 35, pass: 32, minutes: 22, quotas: { 1: 11, 2: 1, 3: 3, 4: 2, 5: 11, 6: 7 } },
  C: { label: "Hạng C", total: 40, pass: 36, minutes: 24, quotas: { 1: 12, 2: 2, 3: 4, 4: 2, 5: 12, 6: 8 } },
  D: { label: "Hạng D1–D", total: 45, pass: 41, minutes: 26, quotas: { 1: 14, 2: 2, 3: 4, 4: 3, 5: 13, 6: 9 } },
};

const state = {
  allQuestions: [],
  progress: loadProgress(),
  soundOn: true,
  audioCtx: null,
  session: null,
  timerHandle: null,
  reviewFilter: "all",
  browseFiltered: [],
  browseShown: BROWSE_PAGE_SIZE,
};

/* ---------- Persistence ---------- */
function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        mastered: Array.isArray(parsed.mastered) ? parsed.mastered : [],
        wrong: Array.isArray(parsed.wrong) ? parsed.wrong : [],
        bestStreak: Number(parsed.bestStreak) || 0,
        examsDone: Number(parsed.examsDone) || 0,
      };
    }
  } catch {
    // Ignore corrupted storage
  }
  return { mastered: [], wrong: [], bestStreak: 0, examsDone: 0 };
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
  } catch {
    // Ignore storage quota errors
  }
}

function recordOutcome(qId, isCorrect) {
  const mastered = new Set(state.progress.mastered);
  const wrong = new Set(state.progress.wrong);
  if (isCorrect) {
    mastered.add(qId);
    wrong.delete(qId);
  } else {
    wrong.add(qId);
  }
  state.progress.mastered = [...mastered];
  state.progress.wrong = [...wrong];
  saveProgress();
}

/* ---------- Sound (Web Audio API) ---------- */
function playTone(type) {
  if (!state.soundOn) return;
  try {
    if (!state.audioCtx) {
      state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    const ctx = state.audioCtx;
    if (ctx.state === "suspended") ctx.resume();

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === "correct") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.07);
      osc.frequency.setValueAtTime(783.99, now + 0.14);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === "wrong") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.linearRampToValueAtTime(140, now + 0.22);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.08);
    }
  } catch {
    // Audio optional
  }
}

/* ---------- Utilities ---------- */
function $(id) {
  return document.getElementById(id);
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeVi(str) {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}` : `${rem}s`;
}

function showView(viewId) {
  for (const id of ["view-home", "view-play", "view-result", "view-browse"]) {
    $(id).classList.toggle("hidden", id !== viewId);
  }
  const inPlay = viewId === "view-play";
  $("topbar-center").classList.toggle("hidden", !inPlay);
  $("timer-track").classList.toggle("hidden", !inPlay);
  $("btn-exit-session").classList.toggle("hidden", !inPlay);
  if (!inPlay) stopTimer();
}

/* ---------- Exam Generator ---------- */
function generateTierExam(tierKey) {
  const cfg = EXAM_TIERS[tierKey] || EXAM_TIERS.B;
  const selected = [];
  for (const [chIdStr, count] of Object.entries(cfg.quotas)) {
    const chId = Number(chIdStr);
    const chPool = shuffle(state.allQuestions.filter((q) => q.chapterId === chId));
    selected.push(...chPool.slice(0, count));
  }
  return selected.sort((a, b) => a.id - b.id);
}

/* ---------- Home Rendering ---------- */
function renderHome() {
  $("stat-mastered").textContent = state.progress.mastered.length;
  $("stat-wrong").textContent = state.progress.wrong.length;
  $("stat-best-streak").textContent = state.progress.bestStreak;
  $("stat-exams").textContent = state.progress.examsDone;
  $("btn-wrong-count").textContent = state.progress.wrong.length;

  const chList = $("chapter-list");
  chList.innerHTML = "";
  for (const ch of CHAPTERS) {
    const qs = state.allQuestions.filter((q) => q.chapterId === ch.id);
    const masteredInCh = qs.filter((q) => state.progress.mastered.includes(q.id)).length;
    const pct = qs.length ? Math.round((masteredInCh / qs.length) * 100) : 0;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chapter-card";

    const small = document.createElement("small");
    small.textContent = `${ch.label} • ${ch.range}`;

    const strong = document.createElement("strong");
    strong.textContent = ch.title;

    const span = document.createElement("span");
    span.textContent = `${qs.length} câu • Đã làm đúng ${masteredInCh}/${qs.length} (${pct}%)`;

    const track = document.createElement("div");
    track.className = "ch-progress-track";
    const fill = document.createElement("div");
    fill.className = "ch-progress-fill";
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    btn.append(small, strong, span, track);
    btn.addEventListener("click", () => {
      startSession({
        mode: "practice",
        title: `${ch.label}: ${ch.title}`,
        questions: qs,
        untimed: $("opt-untimed").checked,
      });
    });
    chList.appendChild(btn);
  }
  showView("view-home");
}

/* ---------- Session Engine ---------- */
function startSession({ mode, title, questions, examTier = null, startIndex = 0, untimed = false }) {
  if (!questions || questions.length === 0) {
    alert("Không có câu hỏi nào trong chế độ này.");
    return;
  }

  const tierCfg = examTier ? EXAM_TIERS[examTier] : null;
  const initTime = mode === "exam"
    ? (tierCfg ? tierCfg.minutes * 60 : 20 * 60)
    : untimed
    ? 0
    : (questions[startIndex]?.timeLimit || 45);

  state.session = {
    mode,
    title,
    examTier,
    passScore: tierCfg ? tierCfg.pass : 27,
    untimed: mode === "practice" && untimed,
    questions,
    index: Math.max(0, Math.min(startIndex, questions.length - 1)),
    answers: {},
    lastPoints: 0,
    score: 0,
    streak: 0,
    maxStreak: 0,
    timeLeft: initTime,
    timeTotal: initTime,
    submitted: false,
  };

  const isExam = mode === "exam";
  document.querySelector(".play-layout").classList.toggle("with-sidebar", isExam);
  $("exam-sidebar").classList.toggle("hidden", !isExam);
  $("btn-submit-exam").classList.toggle("hidden", !isExam);
  $("hud-streak").classList.toggle("hidden", isExam);
  $("hud-score").classList.toggle("hidden", isExam);
  $("hud-timer").classList.toggle("hidden", state.session.untimed);
  $("timer-track").classList.toggle("hidden", state.session.untimed);

  showView("view-play");
  renderQuestion();
  if (!state.session.untimed) startTimer();
}

function stopTimer() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

function startTimer() {
  stopTimer();
  updateTimerUI();
  state.timerHandle = setInterval(() => {
    const s = state.session;
    if (!s || s.submitted || s.untimed) return;

    const curQ = s.questions[s.index];
    if (s.mode === "practice" && s.answers[curQ.id] !== undefined) {
      return;
    }

    s.timeLeft = Math.max(0, s.timeLeft - 1);
    updateTimerUI();

    if (s.timeLeft === 0) {
      if (s.mode === "exam") {
        finishSession(true);
      } else {
        s.answers[curQ.id] = 0;
        s.streak = 0;
        s.lastPoints = 0;
        recordOutcome(curQ.id, false);
        playTone("wrong");
        renderQuestion();
      }
    }
  }, 1000);
}

function updateTimerUI() {
  const s = state.session;
  if (!s || s.untimed) return;
  const pct = s.timeTotal > 0 ? (s.timeLeft / s.timeTotal) * 100 : 0;
  $("hud-timer").querySelector("span").textContent = formatClock(s.timeLeft);
  $("hud-timer").classList.toggle("timer-low", s.timeLeft <= 10);
  $("timer-fill").style.width = `${pct}%`;
}

function renderQuestion() {
  const s = state.session;
  const q = s.questions[s.index];
  const chosen = s.answers[q.id];
  const isPractice = s.mode === "practice";
  const isRevealed = isPractice && chosen !== undefined;

  $("hud-progress").textContent = `${s.index + 1} / ${s.questions.length}`;
  $("hud-streak").querySelector("span").textContent = s.streak;
  $("hud-score").querySelector("span").textContent = s.score.toLocaleString("vi-VN");

  $("q-chapter-tag").textContent = `Chương ${q.chapterId} • ${q.chapterName}`;
  $("q-number-pill").textContent = `Câu ${q.id}`;
  $("q-page-pill").textContent = `Trang ${q.page}`;
  $("q-text").textContent = `Câu ${q.id}. ${q.question}`;

  const toast = $("score-toast");
  if (isPractice && isRevealed && chosen === q.correct && s.lastPoints > 0) {
    toast.textContent = `+${s.lastPoints}`;
    toast.classList.remove("hidden");
  } else {
    toast.classList.add("hidden");
  }

  const imgWrap = $("q-image-wrap");
  const imgEl = $("q-image");
  if (q.image) {
    imgEl.src = q.image;
    imgEl.alt = `Hình minh họa Câu ${q.id}`;
    imgWrap.classList.remove("hidden");
  } else {
    imgEl.src = "";
    imgWrap.classList.add("hidden");
  }

  const grid = $("options-grid");
  grid.className = "options-grid";
  if (q.options.length === 3) grid.classList.add("cols-3");
  else if (q.options.length === 4) grid.classList.add("cols-4");
  grid.innerHTML = "";

  q.options.forEach((optText, idx) => {
    const optNum = idx + 1;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `option-tile tile-${idx}`;

    const keyBadge = document.createElement("span");
    keyBadge.className = "tile-key";
    keyBadge.textContent = String(optNum);

    const textSpan = document.createElement("span");
    textSpan.textContent = optText;

    btn.append(keyBadge, textSpan);

    if (isPractice && isRevealed) {
      btn.disabled = true;
      if (optNum === q.correct) {
        btn.classList.add("is-correct");
      } else if (optNum === chosen) {
        btn.classList.add("is-wrong");
      } else {
        btn.classList.add("is-dimmed");
      }
    } else if (!isPractice && chosen === optNum) {
      btn.classList.add("is-selected");
    }

    btn.addEventListener("click", () => handleSelectOption(optNum));
    grid.appendChild(btn);
  });

  const fb = $("feedback-banner");
  if (isPractice && isRevealed) {
    const ok = chosen === q.correct;
    fb.className = `feedback-banner ${ok ? "ok" : "bad"}`;
    $("feedback-icon").textContent = ok ? "✅" : "❌";
    $("feedback-text").textContent = ok
      ? `Chính xác! ${s.streak >= 3 ? `Chuỗi ${s.streak} câu liên tiếp 🔥` : ""}`
      : chosen === 0
      ? `Hết thời gian! Đáp án đúng là số ${q.correct}.`
      : `Chưa đúng! Đáp án đúng là số ${q.correct}.`;
  } else {
    fb.className = "feedback-banner hidden";
  }

  $("btn-prev").disabled = s.index === 0;
  const isLast = s.index === s.questions.length - 1;
  $("btn-next").textContent = isLast
    ? isPractice
      ? "Xem kết quả ✓"
      : "Câu cuối"
    : "Câu tiếp theo →";
  $("btn-next").disabled = !isPractice && isLast;

  if (!isPractice) {
    renderExamSidebar();
  }
  updateTimerUI();
}

function handleSelectOption(optNum) {
  const s = state.session;
  if (!s || s.submitted) return;
  const q = s.questions[s.index];

  if (s.mode === "practice") {
    if (s.answers[q.id] !== undefined) return;
    s.answers[q.id] = optNum;
    const isCorrect = optNum === q.correct;
    recordOutcome(q.id, isCorrect);

    if (isCorrect) {
      s.streak += 1;
      s.maxStreak = Math.max(s.maxStreak, s.streak);
      if (s.maxStreak > state.progress.bestStreak) {
        state.progress.bestStreak = s.maxStreak;
        saveProgress();
      }
      const speedBonus = s.untimed ? 200 : Math.round((s.timeLeft / Math.max(1, s.timeTotal)) * 400);
      const streakBonus = Math.min(s.streak * 50, 300);
      const pts = 600 + speedBonus + streakBonus;
      s.lastPoints = pts;
      s.score += pts;
      playTone("correct");
    } else {
      s.streak = 0;
      s.lastPoints = 0;
      playTone("wrong");
    }
    renderQuestion();
  } else {
    s.answers[q.id] = optNum;
    playTone("click");
    renderQuestion();
  }
}

function goToIndex(newIndex) {
  const s = state.session;
  if (!s) return;
  if (newIndex < 0) return;
  if (newIndex >= s.questions.length) {
    if (s.mode === "practice") finishSession(false);
    return;
  }
  s.index = newIndex;
  s.lastPoints = 0;
  if (s.mode === "practice" && !s.untimed) {
    const q = s.questions[s.index];
    s.timeTotal = q.timeLimit || 45;
    s.timeLeft = q.timeLimit || 45;
  }
  renderQuestion();
}

function renderExamSidebar() {
  const s = state.session;
  const answeredCount = Object.keys(s.answers).length;
  const cfg = EXAM_TIERS[s.examTier];
  $("sidebar-title").textContent = `Đề ${cfg ? cfg.label : s.examTier} (${s.questions.length} câu)`;
  $("sidebar-answered").textContent = `${answeredCount}/${s.questions.length} đã chọn`;

  const navGrid = $("nav-grid");
  navGrid.innerHTML = "";
  s.questions.forEach((q, idx) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "nav-cell";
    if (s.answers[q.id] !== undefined) cell.classList.add("answered");
    if (idx === s.index) cell.classList.add("current");
    cell.textContent = String(idx + 1);
    cell.title = `Câu ${q.id}`;
    cell.addEventListener("click", () => goToIndex(idx));
    navGrid.appendChild(cell);
  });
}

/* ---------- Result & Review ---------- */
function finishSession(autoTimedOut) {
  const s = state.session;
  if (!s || s.submitted) return;
  s.submitted = true;
  stopTimer();

  let correctCount = 0;
  const wrongQuestions = [];

  for (const q of s.questions) {
    const picked = s.answers[q.id];
    const ok = picked === q.correct;
    if (ok) {
      correctCount += 1;
    } else {
      wrongQuestions.push(q);
    }
    if (s.mode === "exam") {
      recordOutcome(q.id, ok);
    }
  }

  if (s.mode === "exam") {
    state.progress.examsDone += 1;
    saveProgress();
  }

  const total = s.questions.length;
  const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  const badge = $("result-badge");
  const title = $("result-title");
  const sub = $("result-subtitle");

  if (s.mode === "exam") {
    const cfg = EXAM_TIERS[s.examTier];
    const label = cfg ? cfg.label : s.examTier;
    const passed = correctCount >= s.passScore;
    badge.className = `result-badge ${passed ? "pass" : "fail"}`;
    badge.textContent = passed ? `🏆 ĐẠT ${label.toUpperCase()}` : `❌ CHƯA ĐẠT ${label.toUpperCase()}`;
    title.textContent = passed
      ? `Chúc mừng! Bạn đạt ${correctCount}/${total} câu`
      : `Bạn đạt ${correctCount}/${total} câu (cần ≥ ${s.passScore}/${total})`;
    sub.textContent = passed
      ? "Bạn đã đạt ngưỡng điểm lý thuyết của bộ đề thi thử!"
      : `Cần đúng tối thiểu ${s.passScore}/${total} câu để đạt ${label}.${autoTimedOut ? " (Hết giờ làm bài)" : ""}`;
    s.score = correctCount * 1000;
  } else {
    badge.className = `result-badge ${accuracy >= 80 ? "pass" : "fail"}`;
    badge.textContent = accuracy >= 80 ? "🎉 XUẤT SẮC" : "💪 HOÀN THÀNH PHIÊN LUYỆN TẬP";
    title.textContent = s.title;
    sub.textContent =
      wrongQuestions.length === 0
        ? "Tuyệt vời! Bạn trả lời đúng toàn bộ câu hỏi trong phiên này."
        : `Còn ${wrongQuestions.length} câu chưa đúng — đã tự động lưu vào mục "Ôn lại các câu hay sai".`;
  }

  $("res-correct").textContent = `${correctCount}/${total}`;
  $("res-accuracy").textContent = `${accuracy}%`;
  $("res-score").textContent = s.score.toLocaleString("vi-VN");
  $("res-streak").textContent = s.maxStreak;

  const retryBtn = $("btn-retry-wrong-session");
  retryBtn.classList.toggle("hidden", wrongQuestions.length === 0);
  retryBtn.onclick = () => {
    startSession({
      mode: "practice",
      title: `Ôn lại ${wrongQuestions.length} câu vừa sai`,
      questions: wrongQuestions,
      untimed: s.untimed,
    });
  };

  state.reviewFilter = "all";
  document.querySelectorAll("[data-review-filter]").forEach((b) => {
    b.classList.toggle("active", b.dataset.reviewFilter === "all");
  });
  renderReviewList();
  showView("view-result");
}

function buildQuestionReviewCard(q, { picked = null, mode = "browse" } = {}) {
  const ok = mode === "review" && picked === q.correct;
  const card = document.createElement("article");
  card.className = mode === "browse" ? "review-item is-browse" : `review-item ${ok ? "" : "is-wrong"}`;

  const head = document.createElement("div");
  head.className = "review-item-head";

  const numChip = document.createElement("span");
  numChip.className = "meta-chip meta-num";
  numChip.textContent = `Câu ${q.id}`;
  head.appendChild(numChip);

  const chChip = document.createElement("span");
  chChip.className = "meta-chip";
  chChip.textContent = `Chương ${q.chapterId}`;
  head.appendChild(chChip);

  if (mode === "review") {
    const statusChip = document.createElement("span");
    statusChip.className = "meta-chip";
    statusChip.textContent = ok ? "✅ Đúng" : picked ? "❌ Sai" : "⏱ Bỏ trống";
    head.appendChild(statusChip);
  } else {
    const pgChip = document.createElement("span");
    pgChip.className = "meta-chip";
    pgChip.textContent = `Trang ${q.page}`;
    head.appendChild(pgChip);
  }

  const titleEl = document.createElement("strong");
  titleEl.textContent = `Câu ${q.id}. ${q.question}`;

  card.append(head, titleEl);

  if (q.image) {
    const img = document.createElement("img");
    img.className = "review-item-img";
    img.src = q.image;
    img.loading = "lazy";
    img.alt = `Hình Câu ${q.id}`;
    img.addEventListener("click", () => openLightbox(q.image));
    card.appendChild(img);
  }

  const ul = document.createElement("ul");
  ul.className = "review-opts";
  q.options.forEach((opt, idx) => {
    const n = idx + 1;
    const li = document.createElement("li");
    let suffix = "";
    if (n === q.correct) {
      li.className = "opt-correct";
      suffix = mode === "review" ? " ✓ Đáp án đúng" : " ✓";
    } else if (mode === "review" && n === picked) {
      li.className = "opt-picked-wrong";
      suffix = " ✕ Bạn chọn";
    }
    li.textContent = `${n}. ${opt}${suffix}`;
    ul.appendChild(li);
  });

  card.appendChild(ul);
  return card;
}

function renderReviewList() {
  const s = state.session;
  const list = $("review-list");
  list.innerHTML = "";

  const items = s.questions.filter((q) => {
    if (state.reviewFilter === "wrong") return s.answers[q.id] !== q.correct;
    return true;
  });

  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "hero-sub";
    empty.textContent = "Không có câu sai nào trong phiên này 🎉";
    list.appendChild(empty);
    return;
  }

  for (const q of items) {
    list.appendChild(buildQuestionReviewCard(q, { picked: s.answers[q.id], mode: "review" }));
  }
}

/* ---------- Browse / Search 600 Questions ---------- */
function renderBrowseList(resetLimit = true) {
  const rawQuery = $("browse-search").value.trim();
  const query = rawQuery.toLowerCase();
  const normQuery = normalizeVi(rawQuery);
  const filter = $("browse-filter").value;

  if (resetLimit) {
    state.browseShown = BROWSE_PAGE_SIZE;
  }

  state.browseFiltered = state.allQuestions.filter((q) => {
    if (filter === "image" && !q.image) return false;
    if (filter === "text" && q.image) return false;
    if (filter.startsWith("ch") && q.chapterId !== Number(filter.slice(2))) return false;

    if (!query) return true;
    if (String(q.id) === query || `câu ${q.id}` === query || `cau ${q.id}` === normQuery) return true;
    if (q.question.toLowerCase().includes(query) || normalizeVi(q.question).includes(normQuery)) return true;
    return q.options.some((o) => o.toLowerCase().includes(query) || normalizeVi(o).includes(normQuery));
  });

  $("browse-count").textContent = `${state.browseFiltered.length} câu`;
  const container = $("browse-list");
  container.innerHTML = "";

  const slice = state.browseFiltered.slice(0, state.browseShown);
  const frag = document.createDocumentFragment();
  for (const q of slice) {
    frag.appendChild(buildQuestionReviewCard(q, { mode: "browse" }));
  }
  container.appendChild(frag);

  const remaining = state.browseFiltered.length - slice.length;
  const moreWrap = $("browse-more-wrap");
  if (remaining > 0) {
    moreWrap.classList.remove("hidden");
    $("btn-browse-more").textContent = `Hiển thị thêm (${Math.min(BROWSE_PAGE_SIZE, remaining)} / còn ${remaining} câu)`;
  } else {
    moreWrap.classList.add("hidden");
  }
}

/* ---------- Lightbox ---------- */
function openLightbox(src) {
  if (!src) return;
  $("lightbox-img").src = src;
  $("lightbox").classList.remove("hidden");
}

function closeLightbox() {
  $("lightbox").classList.add("hidden");
  $("lightbox-img").src = "";
}

/* ---------- Event Wiring ---------- */
function wireEvents() {
  $("btn-home-logo").addEventListener("click", () => renderHome());
  $("btn-exit-session").addEventListener("click", () => renderHome());
  $("btn-back-home").addEventListener("click", () => renderHome());
  $("btn-browse-home").addEventListener("click", () => renderHome());

  $("btn-sound").addEventListener("click", () => {
    state.soundOn = !state.soundOn;
    $("btn-sound").textContent = state.soundOn ? "🔊" : "🔇";
  });

  $("btn-start-practice").addEventListener("click", () => {
    const doShuffle = $("opt-shuffle").checked;
    const untimed = $("opt-untimed").checked;
    const startNum = Math.max(1, Math.min(600, Number($("opt-start-q").value) || 1));
    const qs = doShuffle ? shuffle(state.allQuestions) : [...state.allQuestions];
    startSession({
      mode: "practice",
      title: doShuffle ? "Luyện 600 câu (Xáo trộn)" : "Luyện toàn bộ 600 câu",
      questions: qs,
      startIndex: doShuffle ? 0 : startNum - 1,
      untimed,
    });
  });

  for (const [btnId, tierKey] of [
    ["btn-exam-b", "B"],
    ["btn-exam-c1", "C1"],
    ["btn-exam-c", "C"],
    ["btn-exam-d", "D"],
  ]) {
    $(btnId).addEventListener("click", () => {
      const cfg = EXAM_TIERS[tierKey];
      startSession({
        mode: "exam",
        examTier: tierKey,
        title: `Thi thử ${cfg.label} (${cfg.total} câu)`,
        questions: generateTierExam(tierKey),
      });
    });
  }

  $("btn-start-images").addEventListener("click", () => {
    const imgQs = state.allQuestions.filter((q) => Boolean(q.image));
    startSession({
      mode: "practice",
      title: `Luyện ${imgQs.length} câu có hình ảnh`,
      questions: imgQs,
      untimed: $("opt-untimed").checked,
    });
  });

  $("btn-start-wrong").addEventListener("click", () => {
    const wrongSet = new Set(state.progress.wrong);
    const qs = state.allQuestions.filter((q) => wrongSet.has(q.id));
    if (qs.length === 0) {
      alert("Bạn chưa có câu sai nào cần ôn lại!");
      return;
    }
    startSession({
      mode: "practice",
      title: `Ôn lại ${qs.length} câu hay sai`,
      questions: qs,
      untimed: $("opt-untimed").checked,
    });
  });

  $("btn-reset-progress").addEventListener("click", () => {
    if (!confirm("Bạn có chắc muốn đặt lại toàn bộ tiến độ luyện tập đã lưu?")) return;
    state.progress = { mastered: [], wrong: [], bestStreak: 0, examsDone: 0 };
    saveProgress();
    renderHome();
  });

  $("btn-open-browse").addEventListener("click", () => {
    showView("view-browse");
    renderBrowseList(true);
  });

  $("browse-search").addEventListener("input", () => renderBrowseList(true));
  $("browse-filter").addEventListener("change", () => renderBrowseList(true));
  $("btn-browse-more").addEventListener("click", () => {
    state.browseShown += BROWSE_PAGE_SIZE;
    renderBrowseList(false);
  });

  $("btn-prev").addEventListener("click", () => {
    if (state.session) goToIndex(state.session.index - 1);
  });

  $("btn-next").addEventListener("click", () => {
    if (state.session) goToIndex(state.session.index + 1);
  });

  $("btn-submit-exam").addEventListener("click", () => {
    const s = state.session;
    if (!s) return;
    const unanswered = s.questions.length - Object.keys(s.answers).length;
    if (unanswered > 0 && !confirm(`Bạn còn ${unanswered} câu chưa chọn đáp án. Vẫn nộp bài?`)) {
      return;
    }
    finishSession(false);
  });

  $("btn-play-again").addEventListener("click", () => {
    const s = state.session;
    if (!s) return renderHome();
    if (s.mode === "exam") {
      startSession({
        mode: "exam",
        examTier: s.examTier,
        title: s.title,
        questions: generateTierExam(s.examTier),
      });
    } else {
      startSession({
        mode: "practice",
        title: s.title,
        questions: s.questions,
        untimed: s.untimed,
      });
    }
  });

  document.querySelectorAll("[data-review-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.reviewFilter = btn.dataset.reviewFilter;
      document.querySelectorAll("[data-review-filter]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      renderReviewList();
    });
  });

  $("q-image").addEventListener("click", () => openLightbox($("q-image").src));
  $("lightbox-close").addEventListener("click", closeLightbox);
  $("lightbox").addEventListener("click", (e) => {
    if (e.target === $("lightbox")) closeLightbox();
  });

  document.addEventListener("keydown", (e) => {
    if (!$("lightbox").classList.contains("hidden")) {
      if (e.key === "Escape") closeLightbox();
      return;
    }
    if ($("view-play").classList.contains("hidden") || !state.session) return;
    if (["1", "2", "3", "4"].includes(e.key)) {
      const optNum = Number(e.key);
      const q = state.session.questions[state.session.index];
      if (optNum <= q.options.length) handleSelectOption(optNum);
    } else if (e.key === "ArrowRight" || e.key === "Enter") {
      e.preventDefault();
      goToIndex(state.session.index + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goToIndex(state.session.index - 1);
    }
  });
}

/* ---------- Boot ---------- */
async function init() {
  wireEvents();
  try {
    const res = await fetch("data/questions.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.allQuestions = await res.json();
    renderHome();
  } catch (err) {
    $("view-home").innerHTML = `
      <div class="result-card">
        <h2>Không thể tải dữ liệu câu hỏi</h2>
        <p class="result-sub">Hãy khởi chạy qua <code>start.bat</code> hoặc <code>python server.py</code> (${err.message}).</p>
      </div>
    `;
  }
}

init();
