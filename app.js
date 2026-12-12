(function () {
  const DATA = window.TOEIC_DATA || [];
  const STORAGE_KEY = "toeic_14_units_progress_v1";

  const PART_NAMES = {
    all: "Tất cả Part",
    "1": "Part 1 (Ảnh)",
    "2": "Part 2 (Hỏi-Đáp)",
    "3": "Part 3 (Hội thoại)",
    "4": "Part 4 (Bài nói)",
    "5": "Part 5 (Điền câu)",
    "6": "Part 6 (Đoạn văn)",
    "7": "Part 7 (Đọc hiểu)",
  };

  let state = {
    unit: 1,
    part: "all",
    mode: "letter", // "letter" | "meaning" | "study"
    quizView: "list", // "list" | "single"
    singleIndex: 0,
    statusFilter: "all",
    statsScope: "56", // "56" | "5" | "6"
    writingSection: "topics", // "topics" | "sentences"
    writingTopic: "all", // "all" | 1..8
    writingMode: "read", // "read" | "practice"
    writingView: "list", // "list" | "single"
    writingSingleIndex: 0,
    writingShowVi: true,
    progress: loadProgress(),
    meaningCache: {}, // key -> shuffled options array
  };

  function loadProgress() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveProgress() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
  }

  function qKey(unitNum, partNum, qNum) {
    return `u${unitNum}_p${partNum}_q${qNum}`;
  }

  function getUnitObj(unitNum) {
    return DATA.find((u) => u.unit === unitNum);
  }

  // Build 4 options keeping the true answer at its exact book letter (A/B/C/D)
  function getFixedLetterOptions(unitNum, partNum, item) {
    const key = "fixed_" + qKey(unitNum, partNum, item.q);
    if (state.meaningCache[key]) return state.meaningCache[key];

    const letters = String(partNum) === "2" ? ["A", "B", "C"] : ["A", "B", "C", "D"];
    const pool = PART_POOLS[String(partNum)] || [];
    const candidates = pool.filter((t) => t !== item.answerText);
    const distractors = [];
    while (distractors.length < letters.length - 1 && candidates.length > 0) {
      const idx = Math.floor(Math.random() * candidates.length);
      distractors.push(candidates.splice(idx, 1)[0]);
    }

    let dIdx = 0;
    const opts = letters.map((ltr) => {
      if (ltr === item.answer) {
        return { letter: ltr, text: item.answerText, isCorrect: true };
      }
      return {
        letter: ltr,
        text: distractors[dIdx++] || `Đáp án ${ltr}`,
        isCorrect: false,
      };
    });
    state.meaningCache[key] = opts;
    return opts;
  }

  // Build pool of answers per Part for "meaning" mode distractors
  const PART_POOLS = {};
  for (let p = 1; p <= 7; p++) {
    const ps = String(p);
    const seen = new Set();
    const list = [];
    DATA.forEach((u) => {
      (u.parts[ps] || []).forEach((item) => {
        if (!item.isNoteOnly && item.answerText && !seen.has(item.answerText)) {
          seen.add(item.answerText);
          list.push(item.answerText);
        }
      });
    });
    PART_POOLS[ps] = list;
  }

  function getShuffledMeaningOptions(unitNum, partNum, item) {
    const key = qKey(unitNum, partNum, item.q);
    if (state.meaningCache[key]) return state.meaningCache[key];

    const pool = PART_POOLS[String(partNum)] || [];
    const distractors = [];
    const used = new Set([item.answerText]);

    // Deterministic-ish or random pick 3 distractors
    const candidates = pool.filter((t) => !used.has(t));
    const numChoices = String(partNum) === "2" ? 3 : 4;
    while (distractors.length < numChoices - 1 && candidates.length > 0) {
      const idx = Math.floor(Math.random() * candidates.length);
      distractors.push(candidates.splice(idx, 1)[0]);
    }

    const opts = [
      { text: item.answerText, isCorrect: true },
      ...distractors.map((t) => ({ text: t, isCorrect: false })),
    ];

    // Fisher-Yates shuffle
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }

    const letters = ["A", "B", "C", "D"];
    const labeled = opts.map((o, idx) => ({
      letter: letters[idx],
      text: o.text,
      isCorrect: o.isCorrect,
    }));
    state.meaningCache[key] = labeled;
    return labeled;
  }

  function updateGlobalScore() {
    let correct = 0;
    let wrong = 0;
    Object.values(state.progress).forEach((entry) => {
      if (entry.isCorrect) correct++;
      else wrong++;
    });
    document.getElementById("totalCorrect").textContent = correct;
    document.getElementById("totalWrong").textContent = wrong;
  }

  function renderUnitPills() {
    const container = document.getElementById("unitPills");
    container.innerHTML = "";

    let allTotal = 0;
    let allDone = 0;
    DATA.forEach((u) => {
      Object.entries(u.parts).forEach(([p, qs]) => {
        qs.forEach((q) => {
          if (q.isNoteOnly) return;
          allTotal++;
          if (state.progress[qKey(u.unit, p, q.q)]) allDone++;
        });
      });
    });
    const allBtn = document.createElement("button");
    allBtn.className = "pill-btn" + (state.unit === "all" ? " active" : "");
    allBtn.innerHTML = `<span>Tất cả 14 bài</span><span class="pill-count">${allDone}/${allTotal}</span>`;
    allBtn.addEventListener("click", () => {
      state.unit = "all";
      if (state.part === "all") state.part = "1";
      state.singleIndex = 0;
      renderQuizView();
    });
    container.appendChild(allBtn);

    DATA.forEach((u) => {
      let total = 0;
      let done = 0;
      Object.entries(u.parts).forEach(([p, qs]) => {
        qs.forEach((q) => {
          if (q.isNoteOnly) return;
          total++;
          if (state.progress[qKey(u.unit, p, q.q)]) done++;
        });
      });

      const btn = document.createElement("button");
      btn.className = "pill-btn" + (state.unit === u.unit ? " active" : "");
      btn.innerHTML = `<span>Unit ${u.unit}</span><span class="pill-count">${done}/${total}</span>`;
      btn.title = u.title;
      btn.addEventListener("click", () => {
        state.unit = u.unit;
        state.singleIndex = 0;
        renderQuizView();
      });
      container.appendChild(btn);
    });
  }

  function renderPartPills() {
    const container = document.getElementById("partPills");
    container.innerHTML = "";
    const keys = ["all", "1", "2", "3", "4", "5", "6", "7"];
    keys.forEach((pk) => {
      const btn = document.createElement("button");
      btn.className = "pill-btn" + (state.part === pk ? " active" : "");
      btn.textContent = PART_NAMES[pk];
      btn.addEventListener("click", () => {
        state.part = pk;
        state.singleIndex = 0;
        renderQuizView();
      });
      container.appendChild(btn);
    });
  }

  function renderUnitBanner(unitsToShow) {
    let total = 0;
    let correct = 0;
    let answered = 0;
    const partsToCount = state.part === "all" ? ["1", "2", "3", "4", "5", "6", "7"] : [state.part];
    unitsToShow.forEach((unitObj) => {
      partsToCount.forEach((p) => {
        (unitObj.parts[p] || []).forEach((q) => {
          if (q.isNoteOnly) return;
          total++;
          const pr = state.progress[qKey(unitObj.unit, p, q.q)];
          if (pr) {
            answered++;
            if (pr.isCorrect) correct++;
          }
        });
      });
    });
    const pct = total ? Math.round((answered / total) * 100) : 0;
    const titleText =
      state.unit === "all"
        ? `Tất cả 14 Unit — ${PART_NAMES[state.part]}`
        : `Unit ${unitsToShow[0].unit}: ${unitsToShow[0].title}`;
    document.getElementById("unitBanner").innerHTML = `
      <div>
        <h2>${escapeHtml(titleText)}</h2>
        <p>Đã làm ${answered}/${total} câu • Đúng ${correct} câu</p>
      </div>
      <div class="unit-progress-wrap">
        <div class="progress-bar-bg">
          <div class="progress-bar-fill" style="width:${pct}%"></div>
        </div>
        <strong>${pct}%</strong>
      </div>
    `;
  }

  function renderQuestions(unitsToShow) {
    const listEl = document.getElementById("questionList");
    listEl.innerHTML = "";

    const partsToShow =
      state.part === "all" ? ["1", "2", "3", "4", "5", "6", "7"] : [state.part];

    // Flatten filtered items for single-question view & list view
    const flatItems = [];
    unitsToShow.forEach((unitObj) => {
      partsToShow.forEach((pKey) => {
        const qs = unitObj.parts[pKey] || [];
        qs.forEach((item) => {
          if (item.isNoteOnly) {
            if (state.statusFilter === "all") flatItems.push({ unitObj, pKey, item });
            return;
          }
          const pr = state.progress[qKey(unitObj.unit, pKey, item.q)];
          if (state.statusFilter === "unanswered" && pr) return;
          if (state.statusFilter === "wrong" && (!pr || pr.isCorrect)) return;
          flatItems.push({ unitObj, pKey, item });
        });
      });
    });

    if (flatItems.length === 0) {
      listEl.innerHTML = `<div class="empty-state">Không có câu hỏi nào phù hợp với bộ lọc hiện tại.</div>`;
      return;
    }

    function buildQuestionCard(unitObj, pKey, item) {
      if (item.isNoteOnly) {
        const noteCard = document.createElement("div");
        noteCard.className = "q-card";
        noteCard.innerHTML = `
          <div class="q-head"><span class="q-badge">Ghi chú</span></div>
          <p class="q-prompt">${escapeHtml(item.question)}</p>
          <div class="q-note">${escapeHtml(item.note)}</div>
        `;
        return noteCard;
      }

      const key = qKey(unitObj.unit, pKey, item.q);
      const saved = state.progress[key];

      const card = document.createElement("div");
      card.className = "q-card" + (saved ? (saved.isCorrect ? " is-correct" : " is-wrong") : "");

      const head = document.createElement("div");
      head.className = "q-head";
      head.innerHTML = `
        <span class="q-badge">Unit ${unitObj.unit} • Part ${pKey} • Câu ${item.q}</span>
        <span class="q-status ${saved ? (saved.isCorrect ? "ok" : "err") : ""}">
          ${saved ? (saved.isCorrect ? "✓ Chính xác" : "✕ Chưa đúng") : "Chưa trả lời"}
        </span>
      `;
      card.appendChild(head);

      if (pKey === "1" && item.image) {
        const imgWrap = document.createElement("div");
        imgWrap.className = "part1-img-wrap";
        imgWrap.innerHTML = `
          <img src="${item.image}" alt="Unit ${unitObj.unit} Part 1 Câu ${item.q}" class="part1-img" loading="lazy" />
          <div class="part1-img-hint">🔍 Bấm vào ảnh để phóng to</div>
        `;
        imgWrap.querySelector("img").addEventListener("click", () => {
          openImgModal(item.image, `Unit ${unitObj.unit} — Part 1 — Câu ${item.q}`);
        });
        card.appendChild(imgWrap);
      }

      const prompt = document.createElement("p");
      prompt.className = "q-prompt";
      if (state.mode === "study") {
        if (item.question) {
          prompt.innerHTML = `${item.q}. ${highlightSignalsHtml(item.question, item, pKey)}`;
        } else if (pKey === "1") {
          prompt.textContent = `${item.q}. Nhìn tranh — Dấu hiệu & Đáp án chuẩn:`;
        } else {
          prompt.textContent = `${item.q}. Đáp án đoạn văn (${pKey === "6" ? "Part 6" : "Câu " + item.q}):`;
        }
      } else {
        if (item.question) {
          prompt.textContent = `${item.q}. ${item.question}`;
        } else if (pKey === "1") {
          prompt.textContent = `${item.q}. Nhìn tranh và chọn đáp án đúng (A, B, C hoặc D):`;
        } else {
          prompt.textContent = `${item.q}. Chọn đáp án đúng cho chỗ trống (${pKey === "6" ? "Part 6" : "Câu " + item.q}):`;
        }
      }
      card.appendChild(prompt);

      if (state.mode === "study") {
        const studyBox = document.createElement("div");
        studyBox.className = "study-answer-box";
        studyBox.innerHTML = `
          <div class="study-answer-main">
            <span class="study-letter-pill">(${item.answer})</span>
            <span>${escapeHtml(item.answerText)}</span>
          </div>
          ${item.note ? `<div class="study-note-pill">💡 Dấu hiệu: ${escapeHtml(item.note)}</div>` : ""}
        `;
        card.appendChild(studyBox);
        return card;
      }

      const optsGrid = document.createElement("div");
      const isLetterMode = state.mode === "letter";
      optsGrid.className = "options-grid";

      if (isLetterMode) {
        const choices = getFixedLetterOptions(unitObj.unit, pKey, item);
        choices.forEach((ch) => {
          const btn = document.createElement("button");
          btn.className = "opt-btn";
          btn.innerHTML = `<span class="opt-letter">${ch.letter}</span><span>${escapeHtml(ch.text)}</span>`;
          if (saved) {
            btn.disabled = true;
            if (ch.isCorrect) btn.classList.add("opt-correct");
            else if (saved.chosen === ch.letter && !saved.isCorrect) btn.classList.add("opt-wrong");
          }
          btn.addEventListener("click", () => {
            state.progress[key] = { chosen: ch.letter, isCorrect: ch.isCorrect };
            saveProgress();
            renderQuizView();
          });
          optsGrid.appendChild(btn);
        });
      } else {
        const choices = getShuffledMeaningOptions(unitObj.unit, pKey, item);
        choices.forEach((ch) => {
          const btn = document.createElement("button");
          btn.className = "opt-btn";
          btn.innerHTML = `<span class="opt-letter">${ch.letter}</span><span>${escapeHtml(ch.text)}</span>`;
          if (saved) {
            btn.disabled = true;
            if (ch.isCorrect) btn.classList.add("opt-correct");
            else if (saved.chosenText === ch.text && !saved.isCorrect) btn.classList.add("opt-wrong");
          }
          btn.addEventListener("click", () => {
            state.progress[key] = { chosen: ch.letter, chosenText: ch.text, isCorrect: ch.isCorrect };
            saveProgress();
            renderQuizView();
          });
          optsGrid.appendChild(btn);
        });
      }
      card.appendChild(optsGrid);

      if (saved) {
        const fb = document.createElement("div");
        fb.className = "q-feedback " + (saved.isCorrect ? "ok" : "err");
        fb.innerHTML = `
          <div><strong>Đáp án chuẩn trong sách:</strong> (${item.answer}) ${escapeHtml(item.answerText)}</div>
          ${item.note ? `<div class="q-note">💡 <em>Giải thích:</em> ${escapeHtml(item.note)}</div>` : ""}
        `;
        card.appendChild(fb);
      }
      return card;
    }

    if (state.quizView === "single") {
      if (state.singleIndex >= flatItems.length) state.singleIndex = flatItems.length - 1;
      if (state.singleIndex < 0) state.singleIndex = 0;

      const cur = flatItems[state.singleIndex];
      const partOrder = ["1", "2", "3", "4", "5", "6", "7"];
      const curPartIdx = partOrder.indexOf(cur.pKey);

      const navBar = document.createElement("div");
      navBar.className = "single-nav-bar";
      navBar.innerHTML = `
        <div class="single-nav-group">
          <button type="button" class="single-nav-btn" id="prevQBtn" ${state.singleIndex === 0 ? "disabled" : ""}>⬅️ Câu trước</button>
          <span class="single-counter">Câu ${state.singleIndex + 1} / ${flatItems.length} (Part ${cur.pKey})</span>
          <button type="button" class="single-nav-btn primary" id="nextQBtn" ${state.singleIndex >= flatItems.length - 1 ? "disabled" : ""}>Câu tiếp ➡️</button>
        </div>
        <div class="single-nav-group">
          <button type="button" class="single-nav-btn" id="prevPartBtn" ${curPartIdx <= 0 ? "disabled" : ""}>⏮️ Part trước</button>
          <button type="button" class="single-nav-btn" id="nextPartBtn" ${curPartIdx >= partOrder.length - 1 ? "disabled" : ""}>Part tiếp ⏭️</button>
        </div>
      `;

      listEl.appendChild(navBar);
      listEl.appendChild(buildQuestionCard(cur.unitObj, cur.pKey, cur.item));

      navBar.querySelector("#prevQBtn").addEventListener("click", () => {
        if (state.singleIndex > 0) { state.singleIndex--; renderQuizView(); }
      });
      navBar.querySelector("#nextQBtn").addEventListener("click", () => {
        if (state.singleIndex < flatItems.length - 1) { state.singleIndex++; renderQuizView(); }
      });
      navBar.querySelector("#prevPartBtn").addEventListener("click", () => {
        if (curPartIdx > 0) {
          const prevP = partOrder[curPartIdx - 1];
          if (state.part === "all") {
            const idx = flatItems.findIndex((x) => x.pKey === prevP);
            if (idx !== -1) state.singleIndex = idx;
          } else {
            state.part = prevP;
            state.singleIndex = 0;
          }
          renderQuizView();
        }
      });
      navBar.querySelector("#nextPartBtn").addEventListener("click", () => {
        if (curPartIdx < partOrder.length - 1) {
          const nextP = partOrder[curPartIdx + 1];
          if (state.part === "all") {
            const idx = flatItems.findIndex((x) => x.pKey === nextP);
            if (idx !== -1) state.singleIndex = idx;
          } else {
            state.part = nextP;
            state.singleIndex = 0;
          }
          renderQuizView();
        }
      });
      return;
    }

    if (state.unit === "all") {
      unitsToShow.forEach((unitObj) => {
        const uItems = flatItems.filter((x) => x.unitObj.unit === unitObj.unit);
        if (uItems.length === 0) return;

        const secTitle = document.createElement("div");
        secTitle.className = "part-section-title";
        secTitle.textContent = `📌 Unit ${unitObj.unit}: ${unitObj.title} — ${PART_NAMES[state.part]} (${uItems.length} câu)`;
        listEl.appendChild(secTitle);

        if (state.mode === "study") {
          const keyItems = uItems.map((x) => x.item).filter((x) => !x.isNoteOnly && x.answer);
          if (keyItems.length > 0) {
            const strip = document.createElement("div");
            strip.className = "part-quick-keys";
            strip.innerHTML =
              `<span class="part-quick-keys-label">⚡ Đáp án U${unitObj.unit}-P${state.part}:</span>` +
              keyItems.map((x) => `<span class="quick-key-chip">${x.q}.${x.answer}</span>`).join("");
            listEl.appendChild(strip);
          }
        }

        uItems.forEach(({ pKey, item }) => {
          listEl.appendChild(buildQuestionCard(unitObj, pKey, item));
        });
      });
      return;
    }

    const singleUnit = unitsToShow[0];
    partsToShow.forEach((pKey) => {
      const partItems = flatItems.filter((x) => x.pKey === pKey);
      if (partItems.length === 0) return;

      const secTitle = document.createElement("div");
      secTitle.className = "part-section-title";
      secTitle.textContent = `📌 ${PART_NAMES[pKey]} (${partItems.length} câu)`;
      listEl.appendChild(secTitle);

      if (state.mode === "study") {
        const keyItems = partItems.map((x) => x.item).filter((x) => !x.isNoteOnly && x.answer);
        if (keyItems.length > 0) {
          const strip = document.createElement("div");
          strip.className = "part-quick-keys";
          strip.innerHTML =
            `<span class="part-quick-keys-label">⚡ Đáp án Part ${pKey}:</span>` +
            keyItems.map((x) => `<span class="quick-key-chip">${x.q}.${x.answer}</span>`).join("");
          listEl.appendChild(strip);
        }
      }

      partItems.forEach(({ item }) => {
        listEl.appendChild(buildQuestionCard(singleUnit, pKey, item));
      });
    });
  }

  function renderQuizView() {
    updateGlobalScore();
    renderUnitPills();
    renderPartPills();
    const unitsToShow = state.unit === "all" ? DATA : [getUnitObj(state.unit)].filter(Boolean);
    if (unitsToShow.length > 0) {
      renderUnitBanner(unitsToShow);
      renderQuestions(unitsToShow);
    }
  }

  // ================= PART 5 & 6 SUMMARY =================
  function computePart56Stats(scope) {
    const parts = scope === "56" ? ["5", "6"] : [scope];
    const letterCounts = { A: 0, B: 0, C: 0, D: 0 };
    const unitRows = [];
    const wordMap = new Map(); // normalized word -> { word, count, letters: {A,B,C,D}, items: [] }
    let total = 0;

    DATA.forEach((u) => {
      const uLetters = { A: 0, B: 0, C: 0, D: 0 };
      let uTotal = 0;
      parts.forEach((p) => {
        (u.parts[p] || []).forEach((item) => {
          if (item.isNoteOnly || !item.answer) return;
          total++;
          uTotal++;
          letterCounts[item.answer] = (letterCounts[item.answer] || 0) + 1;
          uLetters[item.answer] = (uLetters[item.answer] || 0) + 1;

          const norm = item.answerText.trim().toLowerCase();
          if (!wordMap.has(norm)) {
            wordMap.set(norm, {
              word: item.answerText.trim(),
              count: 0,
              letters: { A: 0, B: 0, C: 0, D: 0 },
              items: [],
            });
          }
          const entry = wordMap.get(norm);
          entry.count++;
          entry.letters[item.answer]++;
          entry.items.push({
            unit: u.unit,
            unitTitle: u.title,
            part: p,
            q: item.q,
            question: item.question,
            answer: item.answer,
            answerText: item.answerText,
            note: item.note,
          });
        });
      });
      unitRows.push({
        unit: u.unit,
        title: u.title,
        total: uTotal,
        letters: uLetters,
      });
    });

    const words = Array.from(wordMap.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.word.localeCompare(b.word);
    });

    return { total, letterCounts, unitRows, words };
  }

  function renderStats56() {
    const scope = state.statsScope;
    const stats = computePart56Stats(scope);
    const { total, letterCounts, unitRows, words } = stats;

    // Top letter
    const sortedLetters = Object.entries(letterCounts).sort((a, b) => b[1] - a[1]);
    const topLetter = sortedLetters[0];
    const topLetterPct = total ? ((topLetter[1] / total) * 100).toFixed(1) : "0";
    const topWord = words[0];
    const topWordPct = total && topWord ? ((topWord.count / total) * 100).toFixed(1) : "0";

    const scopeLabel = scope === "56" ? "Part 5 + Part 6" : `Part ${scope}`;
    document.getElementById("kpiGrid").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Tổng số câu (${scopeLabel})</div>
        <div class="kpi-val">${total}</div>
        <div class="kpi-sub">Trên toàn bộ 14 Unit</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Chữ cái đúng nhiều nhất</div>
        <div class="kpi-val">(${topLetter[0]}) — ${topLetterPct}%</div>
        <div class="kpi-sub">${topLetter[1]} / ${total} câu</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Từ đáp án đúng nhiều nhất</div>
        <div class="kpi-val">"${escapeHtml(topWord ? topWord.word : "-")}"</div>
        <div class="kpi-sub">${topWord ? topWord.count : 0} câu (${topWordPct}%)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Số từ/cụm từ khác nhau</div>
        <div class="kpi-val">${words.length}</div>
        <div class="kpi-sub">Đáp án xuất hiện trong ${scopeLabel}</div>
      </div>
    `;

    // Letter bar chart
    const chartEl = document.getElementById("letterChart");
    chartEl.innerHTML = ["A", "B", "C", "D"]
      .map((ltr) => {
        const cnt = letterCounts[ltr] || 0;
        const pct = total ? ((cnt / total) * 100).toFixed(1) : "0.0";
        const isTop = ltr === topLetter[0];
        return `
          <div class="letter-row">
            <div class="letter-row-head">
              <span>Đáp án (${ltr}) ${isTop ? '<span class="top-tag">🏆 Nhiều nhất</span>' : ""}</span>
              <span>${cnt} câu (${pct}%)</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill ${isTop ? "is-top" : ""}" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join("");

    // Unit letter table
    const unitTbl = document.getElementById("unitLetterTable");
    unitTbl.innerHTML = `
      <thead>
        <tr>
          <th>Unit</th>
          <th>A</th>
          <th>B</th>
          <th>C</th>
          <th>D</th>
          <th>Nhiều nhất</th>
        </tr>
      </thead>
      <tbody>
        ${unitRows
          .map((r) => {
            const maxVal = Math.max(r.letters.A, r.letters.B, r.letters.C, r.letters.D);
            const best = ["A", "B", "C", "D"].filter((l) => r.letters[l] === maxVal).join(", ");
            return `
              <tr>
                <td><strong>U${r.unit}</strong></td>
                <td>${r.letters.A}</td>
                <td>${r.letters.B}</td>
                <td>${r.letters.C}</td>
                <td>${r.letters.D}</td>
                <td><span class="mini-badge">${best} (${maxVal})</span></td>
              </tr>
            `;
          })
          .join("")}
      </tbody>
    `;

    // Top words table
    const query = (document.getElementById("wordSearchInput").value || "").trim().toLowerCase();
    const filteredWords = query
      ? words.filter((w) => w.word.toLowerCase().includes(query))
      : words;

    const wordsTbl = document.getElementById("topWordsTable");
    wordsTbl.innerHTML = `
      <thead>
        <tr>
          <th>#</th>
          <th>Từ / Đáp án đúng</th>
          <th>Số câu đúng</th>
          <th>Tỉ lệ (%)</th>
          <th>Chữ cái (A/B/C/D)</th>
          <th>Xuất hiện ở</th>
        </tr>
      </thead>
      <tbody>
        ${filteredWords
          .map((w, idx) => {
            const pct = total ? ((w.count / total) * 100).toFixed(2) : "0.00";
            const ltrBadges = ["A", "B", "C", "D"]
              .filter((l) => w.letters[l] > 0)
              .map((l) => `<span class="mini-badge">${l}:${w.letters[l]}</span>`)
              .join("");
            const locs = w.items
              .slice(0, 5)
              .map((it) => `U${it.unit}-P${it.part}.${it.q}`)
              .join(", ") + (w.items.length > 5 ? ` (+${w.items.length - 5})` : "");
            return `
              <tr class="clickable-row" data-word-idx="${idx}">
                <td>${idx + 1}</td>
                <td><span class="word-chip">${escapeHtml(w.word)}</span></td>
                <td><strong>${w.count}</strong></td>
                <td>${pct}%</td>
                <td>${ltrBadges}</td>
                <td class="muted">${locs}</td>
              </tr>
            `;
          })
          .join("")}
      </tbody>
    `;

    wordsTbl.querySelectorAll("tbody tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const idx = Number(tr.getAttribute("data-word-idx"));
        const w = filteredWords[idx];
        if (w) openWordModal(w);
      });
    });
  }

  // ================= MODALS & EVENTS =================
  function openImgModal(src, caption, cueText) {
    document.getElementById("imgModalSrc").src = src;
    const capEl = document.getElementById("imgModalCaption");
    if (cueText) {
      capEl.innerHTML = `${escapeHtml(caption)} <span class="modal-caption-cue">(${escapeHtml(cueText)})</span>`;
    } else {
      capEl.textContent = caption;
    }
    document.getElementById("imgModal").hidden = false;
  }

  function openWordModal(w) {
    document.getElementById("wordModalTitle").textContent = `Đáp án "${w.word}" (${w.count} câu)`;
    const body = document.getElementById("wordModalBody");
    body.innerHTML = w.items
      .map(
        (it) => `
        <div class="word-occ-item">
          <div><strong>Unit ${it.unit} (${escapeHtml(it.unitTitle)}) • Part ${it.part} • Câu ${it.q}</strong></div>
          <div style="margin-top:4px;">${it.question ? escapeHtml(it.question) : "(Đoạn văn Part 6)"} → <strong style="color:var(--green)">(${it.answer}) ${escapeHtml(it.answerText)}</strong></div>
          ${it.note ? `<div class="q-note">💡 ${escapeHtml(it.note)}</div>` : ""}
        </div>
      `
      )
      .join("");
    document.getElementById("wordModal").hidden = false;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Highlight TOEIC grammar/question signals in yellow
  function highlightSignalsHtml(questionText, item, partKey) {
    const text = String(questionText || "");
    const ranges = [];

    function addMatches(regex) {
      let m;
      while ((m = regex.exec(text)) !== null) {
        if (m[0].trim().length > 0) {
          ranges.push([m.index, m.index + m[0].length]);
        }
        if (m.index === regex.lastIndex) regex.lastIndex++;
      }
    }

    // 1. Extract English cue words from item.note (e.g. "afford + to V", "look forward to + V-ing")
    if (item.note) {
      const noteClean = item.note
        .replace(/\b(V_0|V-ing|V3\/ed|V2\/ed|to V|adj|adv|S|O|N)\b/gi, " ")
        .replace(/[+→(),]/g, " ");
      const tokens = noteClean.split(/\s+/).filter((t) => /^[A-Za-z'-]{2,}$/.test(t));
      const stop = new Set(["the", "and", "not", "for", "sau", "cần", "chỉ", "hiện", "tại", "quá", "khứ", "đơn", "loại", "câu", "hỏi", "đuôi", "đầu", "đảo", "ngữ", "mốc", "giờ", "làm", "chủ", "ngữ", "vật", "hoặc"]);
      tokens.forEach((tok) => {
        if (stop.has(tok.toLowerCase())) return;
        // Match word or inflected prefix (e.g. consider -> considering, ask -> asked)
        const stem = tok.length >= 4 ? tok.slice(0, Math.min(tok.length, 5)) : tok;
        const re = new RegExp(`\\b${escapeRegex(stem)}[A-Za-z']*\\b`, "gi");
        addMatches(re);
      });
    }

    // 2. Curated high-yield TOEIC signal patterns
    const signalPatterns = partKey === "5"
      ? [
          /\b(would like|had better|looking forward to|look forward to|cut down|be opposed|opposed|married|guilty|convicted|dependent|indifferent|particular|prior|unable|weather|let's|it's time|it's essential|recommend that|suggested that|as soon as|the moment|so that|in detail|from now|twice as|no longer|hardly|never|not only|neither|both|each of|a number of|two thirds|three hours|usually|lately|since|ago|already|yet|still|yesterday|tomorrow|although|though|despite|because of|whereas|otherwise|unless|if|whenever|than|as|the more|most|tallest|smaller|more|less|least|another|either|a few|every|much|many|any|some|nobody|without|whose|who|where|why|which|what|wish)\b/gi,
          /\b(afford|consider|considering|forget|asked|watch|heard|made|keep|take|run|do|criticized|arrested|disappeared|belongs|owned|transfer)\b/gi,
          /\b(at|by|for|from|in|of|on|to|with)\s+(?=_______)/gi,
          /(?<=_______\s)\b(to|on|off|of|for|in|at|with|from|than|as|up|after)\b/gi,
        ]
      : [
          /\b(how far|how much|how many|how long|how often|what time|what kind|what|where|when|who|whom|whose|why|which|is|are|was|were|can|could|would|will|have|has|did|does|do|not|most|minimum|first|last|next|true|purpose|best|main)\b/gi,
        ];

    signalPatterns.forEach(addMatches);

    // 3. Fallback for Part 5 if nothing matched: highlight the word right before or after _______
    if (ranges.length === 0 && text.includes("_______")) {
      addMatches(/\b[A-Za-z'-]+\b(?=\s+_______)/g);
      if (ranges.length === 0) {
        addMatches(/(?<=_______\s)\b[A-Za-z'-]+\b/g);
      }
    }

    if (ranges.length === 0) return escapeHtml(text);

    // Merge overlapping ranges
    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [];
    for (const r of ranges) {
      if (!merged.length || r[0] > merged[merged.length - 1][1]) {
        merged.push([...r]);
      } else {
        merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], r[1]);
      }
    }

    let out = "";
    let cursor = 0;
    for (const [start, end] of merged) {
      if (start > cursor) out += escapeHtml(text.slice(cursor, start));
      out += `<mark class="hl-signal">${escapeHtml(text.slice(start, end))}</mark>`;
      cursor = end;
    }
    if (cursor < text.length) out += escapeHtml(text.slice(cursor));
    return out;
  }

  // Tab switching
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.getAttribute("data-tab");
      document.getElementById("tab-" + target).classList.add("active");
      if (target === "stats56") renderStats56();
      if (target === "writing") renderWritingView();
    });
  });

  // ================= WRITING 8 TOPICS + 30 SENTENCES =================
  const WRITING_TOPICS = window.WRITING_TOPICS || [];
  const WRITING_SENTENCES = window.WRITING_SENTENCES || [];

  function highlightSentenceCues(sentence, cues) {
    const cueWords = cues
      .split(/[\/\s]+/)
      .map((w) => w.trim())
      .filter((w) => /^[A-Za-z]{2,}$/.test(w));
    const fixedCues = [
      "; therefore,",
      "; moreover,",
      "so much work that",
      "so that",
      "while",
      "whereas",
      "although",
      "because",
      "when",
      "after",
      "if",
      "who",
      "that",
      "how to",
    ];
    const allTerms = Array.from(new Set([...fixedCues, ...cueWords]));
    const ranges = [];
    allTerms.forEach((term) => {
      const escaped = escapeRegex(term);
      const isAlpha = /^[A-Za-z\s]+$/.test(term);
      const re = new RegExp(isAlpha ? `\\b${escaped}[A-Za-z']*\\b` : escaped, "gi");
      let m;
      while ((m = re.exec(sentence)) !== null) {
        ranges.push([m.index, m.index + m[0].length]);
        if (m.index === re.lastIndex) re.lastIndex++;
      }
    });
    if (!ranges.length) return escapeHtml(sentence);
    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [];
    for (const r of ranges) {
      if (!merged.length || r[0] > merged[merged.length - 1][1]) merged.push([...r]);
      else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], r[1]);
    }
    let out = "";
    let cur = 0;
    for (const [s, e] of merged) {
      if (s > cur) out += escapeHtml(sentence.slice(cur, s));
      out += `<mark class="hl-signal">${escapeHtml(sentence.slice(s, e))}</mark>`;
      cur = e;
    }
    if (cur < sentence.length) out += escapeHtml(sentence.slice(cur));
    return out;
  }

  function highlightWritingTemplate(text) {
    const cues = /\b(Nowadays|In my opinion|However|I think this is a very good rule|I prefer to|I totally agree that|I totally disagree that|First|Second|For example|In conclusion|I strongly believe that|also)\b/gi;
    let out = "";
    let last = 0;
    let m;
    while ((m = cues.exec(text)) !== null) {
      if (m.index > last) out += escapeHtml(text.slice(last, m.index));
      out += `<mark class="hl-signal">${escapeHtml(m[0])}</mark>`;
      last = m.index + m[0].length;
    }
    if (last < text.length) out += escapeHtml(text.slice(last));
    return out;
  }

  function renderWritingPills() {
    const container = document.getElementById("writingPills");
    if (!container) return;
    container.innerHTML = "";

    const allBtn = document.createElement("button");
    allBtn.className = "pill-btn" + (state.writingTopic === "all" ? " active" : "");
    allBtn.textContent = "Tất cả 8 Topic";
    allBtn.addEventListener("click", () => {
      state.writingTopic = "all";
      renderWritingView();
    });
    container.appendChild(allBtn);

    WRITING_TOPICS.forEach((tp) => {
      const btn = document.createElement("button");
      btn.className = "pill-btn" + (state.writingTopic === tp.id ? " active" : "");
      btn.textContent = `Topic ${tp.id}`;
      btn.title = tp.title;
      btn.addEventListener("click", () => {
        state.writingTopic = tp.id;
        renderWritingView();
      });
      container.appendChild(btn);
    });
  }

  function renderWritingView() {
    const topicsRow = document.getElementById("writingTopicsRow");
    const viWrap = document.getElementById("writingViWrap");
    const wToggle = document.getElementById("writingViewToggle");
    const isTopicsMode = state.writingSection === "topics" || state.writingSection === "topics_prompt";
    if (topicsRow) topicsRow.style.display = isTopicsMode ? "" : "none";
    if (viWrap) viWrap.style.display = isTopicsMode ? "" : "none";
    if (wToggle) wToggle.style.display = state.writingSection === "sentences" ? "inline-flex" : "none";

    document.querySelectorAll("#writingSectionPills .pill-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-wsec") === state.writingSection);
    });

    const listEl = document.getElementById("writingList");
    if (!listEl) return;
    listEl.innerHTML = "";

    if (state.writingSection === "sentences") {
      const tips = document.createElement("details");
      tips.className = "writing-tips-banner";
      tips.innerHTML = `
        <summary>💡 Mẹo nhỏ nhớ nhanh 30 câu (Bấm để mở/ẩn) ▾</summary>
        <ol>
          <li><strong>Hành động đang diễn ra trong tranh:</strong> Luôn chia thì hiện tại tiếp diễn (<code>is/are + V-ing</code>).</li>
          <li><strong>Dấu chấm phẩy (<code>;</code>):</strong> Nhớ đặt dấu <code>;</code> trước <code>therefore</code> (câu 20) và <code>moreover</code> (câu 19), theo sau là dấu phẩy (<code>,</code>).</li>
          <li><strong>Cấu trúc <code>so ... that</code> (câu 16):</strong> <code>so much work that...</code> (nhiều việc đến nỗi mà).</li>
        </ol>
      `;
      listEl.appendChild(tips);

      const sentencesToRender =
        state.writingView === "single"
          ? [WRITING_SENTENCES[Math.min(Math.max(0, state.writingSingleIndex), WRITING_SENTENCES.length - 1)]]
          : WRITING_SENTENCES;

      if (state.writingView === "single") {
        if (state.writingSingleIndex >= WRITING_SENTENCES.length) state.writingSingleIndex = WRITING_SENTENCES.length - 1;
        if (state.writingSingleIndex < 0) state.writingSingleIndex = 0;
        const wNav = document.createElement("div");
        wNav.className = "single-nav-bar";
        wNav.innerHTML = `
          <div class="single-nav-group">
            <button type="button" class="single-nav-btn" id="prevWSBtn" ${state.writingSingleIndex === 0 ? "disabled" : ""}>⬅️ Câu trước</button>
            <span class="single-counter">Câu ${state.writingSingleIndex + 1} / ${WRITING_SENTENCES.length}</span>
            <button type="button" class="single-nav-btn primary" id="nextWSBtn" ${state.writingSingleIndex >= WRITING_SENTENCES.length - 1 ? "disabled" : ""}>Câu tiếp ➡️</button>
          </div>
        `;
        wNav.querySelector("#prevWSBtn").addEventListener("click", () => {
          if (state.writingSingleIndex > 0) { state.writingSingleIndex--; renderWritingView(); }
        });
        wNav.querySelector("#nextWSBtn").addEventListener("click", () => {
          if (state.writingSingleIndex < WRITING_SENTENCES.length - 1) { state.writingSingleIndex++; renderWritingView(); }
        });
        listEl.appendChild(wNav);
      }

      sentencesToRender.forEach((item) => {
        const card = document.createElement("div");
        card.className = "q-card";
        const imgHtml = item.image
          ? `<div class="writing-img-box">
               <img src="${item.image}" alt="Viết câu ${item.id}" class="writing-img-click" loading="lazy" />
               <div class="writing-img-overlay">
                 <span class="writing-img-cue">Câu ${item.id}: (${escapeHtml(item.cues)})</span>
                 <span class="writing-img-zoom-hint">🔍 Bấm ảnh để phóng to</span>
               </div>
             </div>`
          : `<div class="muted" style="font-size:12px;margin-bottom:8px;">(Câu ${item.id} chưa có ảnh trong thư mục viet)</div>`;

        if (state.writingMode === "read") {
          card.innerHTML = `
            <div class="q-head">
              <span class="q-badge">Câu ${item.id} / 30</span>
              <span class="cue-pill">Gợi ý: (${escapeHtml(item.cues)})</span>
            </div>
            ${imgHtml}
            <p class="writing-en">${highlightSentenceCues(item.sentence, item.cues)}</p>
          `;
        } else {
          card.innerHTML = `
            <div class="q-head">
              <span class="q-badge">Câu ${item.id} / 30</span>
              <span class="cue-pill">Từ gợi ý: (${escapeHtml(item.cues)})</span>
            </div>
            ${imgHtml}
            <textarea class="writing-practice-input" style="min-height:48px;" placeholder="Viết câu hoàn chỉnh từ gợi ý (${escapeHtml(item.cues)})..."></textarea>
            <div class="writing-practice-actions">
              <button type="button" class="btn-secondary btn-sm btn-toggle-ans">👁️ Hiện câu mẫu</button>
              <span class="muted match-feedback"></span>
            </div>
            <div class="writing-reveal-box" hidden>${highlightSentenceCues(item.sentence, item.cues)}</div>
          `;
          const ta = card.querySelector("textarea");
          const revBtn = card.querySelector(".btn-toggle-ans");
          const revBox = card.querySelector(".writing-reveal-box");
          const fb = card.querySelector(".match-feedback");

          revBtn.addEventListener("click", () => {
            revBox.hidden = !revBox.hidden;
            revBtn.textContent = revBox.hidden ? "👁️ Hiện câu mẫu" : "🙈 Ẩn câu mẫu";
          });

          ta.addEventListener("input", () => {
            const normUser = ta.value.trim().toLowerCase().replace(/\s+/g, " ");
            const normTarget = item.sentence.trim().toLowerCase().replace(/\s+/g, " ");
            if (!normUser) fb.textContent = "";
            else if (normUser === normTarget) fb.innerHTML = `<strong style="color:var(--green)">✓ Chính xác 100%!</strong>`;
            else if (normTarget.startsWith(normUser)) fb.innerHTML = `<span style="color:var(--primary)">Đang gõ đúng hướng...</span>`;
            else fb.innerHTML = `<span style="color:var(--amber)">Khác mẫu một chút (bấm Hiện câu mẫu để so sánh)</span>`;
          });
        }

        const imgEl = card.querySelector(".writing-img-click");
        if (imgEl) {
          imgEl.addEventListener("click", () => {
            openImgModal(item.image, `Câu ${item.id}:`, item.cues);
          });
        }
        listEl.appendChild(card);
      });
      return;
    }

    renderWritingPills();

    const topics =
      state.writingTopic === "all"
        ? WRITING_TOPICS
        : WRITING_TOPICS.filter((t) => t.id === state.writingTopic);

    topics.forEach((tp) => {
      const card = document.createElement("div");
      card.className = "writing-card";

      const isPromptTrick = state.writingSection === "topics_prompt";
      const badgeText = isPromptTrick
        ? "Mẹo chép từ đề (Mở & Kết) + Thân giữ nguyên"
        : "4 đoạn • Chuẩn khung Mở - Thân 1 - Thân 2 - Kết";

      const head = document.createElement("div");
      head.className = "writing-card-head";
      head.innerHTML = `
        <h3>✍️ Topic ${tp.id}: ${escapeHtml(tp.title)}</h3>
        <span class="q-badge">${badgeText}</span>
      `;
      card.appendChild(head);

      if (tp.promptEn) {
        const promptBox = document.createElement("div");
        promptBox.className = "writing-prompt-box";
        const promptCues = /\b(smoke in many public places|good rule or a bad rule|eat at food stands or restaurants|prepare and eat food at home|grow up in the countryside|same salary as older colleagues|do anything they can to make a profit|Why is music important|Watching TV is bad for children|free time outdoors|leisure time indoors)\b/gi;
        const highlightedPrompt = tp.promptEn.replace(promptCues, (m) => `<mark class="hl-signal">${escapeHtml(m)}</mark>`);
        promptBox.innerHTML = `
          <span class="writing-prompt-tag">📌 Đề bài nhận diện</span>
          <p class="writing-prompt-en">${highlightedPrompt}</p>
          ${state.writingShowVi && tp.promptVi ? `<p class="writing-prompt-vi"><strong>Dịch đề:</strong> ${escapeHtml(tp.promptVi)}</p>` : ""}
        `;
        card.appendChild(promptBox);
      }

      const activeParas = tp.paragraphs.map((p) => {
        if (!isPromptTrick) return p;
        if (p.label === "Mở bài" && tp.promptIntro) return { label: "Mở bài (Chép từ đề)", en: tp.promptIntro.en, vi: tp.promptIntro.vi };
        if (p.label === "Kết bài" && tp.promptOutro) return { label: "Kết bài (Chép từ đề)", en: tp.promptOutro.en, vi: tp.promptOutro.vi };
        return p;
      });

      activeParas.forEach((p) => {
        const pDiv = document.createElement("div");
        pDiv.className = "writing-para";

        if (state.writingMode === "read") {
          pDiv.innerHTML = `
            <span class="writing-para-label">${escapeHtml(p.label)}</span>
            <p class="writing-en">${highlightWritingTemplate(p.en)}</p>
            ${state.writingShowVi ? `<p class="writing-vi"><strong>Dịch:</strong> ${escapeHtml(p.vi)}</p>` : ""}
          `;
        } else {
          pDiv.innerHTML = `
            <span class="writing-para-label">${escapeHtml(p.label)}</span>
            <p class="writing-vi" style="margin-top:2px;"><strong>Gợi ý tiếng Việt:</strong> ${escapeHtml(p.vi)}</p>
            <textarea class="writing-practice-input" placeholder="Gõ lại đoạn ${escapeHtml(p.label)} bằng tiếng Anh..."></textarea>
            <div class="writing-practice-actions">
              <button type="button" class="btn-secondary btn-sm btn-toggle-ans">👁️ Hiện đáp án chuẩn</button>
              <span class="muted match-feedback"></span>
            </div>
            <div class="writing-reveal-box" hidden>${highlightWritingTemplate(p.en)}</div>
          `;
          const ta = pDiv.querySelector("textarea");
          const revBtn = pDiv.querySelector(".btn-toggle-ans");
          const revBox = pDiv.querySelector(".writing-reveal-box");
          const fb = pDiv.querySelector(".match-feedback");

          revBtn.addEventListener("click", () => {
            revBox.hidden = !revBox.hidden;
            revBtn.textContent = revBox.hidden ? "👁️ Hiện đáp án chuẩn" : "🙈 Ẩn đáp án";
          });

          ta.addEventListener("input", () => {
            const normUser = ta.value.trim().toLowerCase().replace(/\s+/g, " ");
            const normTarget = p.en.trim().toLowerCase().replace(/\s+/g, " ");
            if (!normUser) {
              fb.textContent = "";
            } else if (normUser === normTarget) {
              fb.innerHTML = `<strong style="color:var(--green)">✓ Chính xác 100%!</strong>`;
            } else if (normTarget.startsWith(normUser)) {
              fb.innerHTML = `<span style="color:var(--primary)">Đang gõ đúng hướng...</span>`;
            } else {
              fb.innerHTML = `<span style="color:var(--amber)">Khác mẫu một chút (bấm Hiện đáp án để so sánh)</span>`;
            }
          });
        }
        card.appendChild(pDiv);
      });

      listEl.appendChild(card);
    });
  }

  document.querySelectorAll("#writingSectionPills .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.writingSection = btn.getAttribute("data-wsec");
      renderWritingView();
    });
  });

  document.querySelectorAll('input[name="writingMode"]').forEach((r) => {
    r.addEventListener("change", (e) => {
      state.writingMode = e.target.value;
      renderWritingView();
    });
  });

  document.getElementById("toggleWritingVi").addEventListener("change", (e) => {
    state.writingShowVi = e.target.checked;
    renderWritingView();
  });

  // Quiz mode radios
  document.querySelectorAll('input[name="quizMode"]').forEach((r) => {
    r.addEventListener("change", (e) => {
      state.mode = e.target.value;
      renderQuizView();
    });
  });

  document.querySelectorAll("#quizViewToggle .view-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#quizViewToggle .view-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.quizView = btn.getAttribute("data-view");
      state.singleIndex = 0;
      renderQuizView();
    });
  });

  document.querySelectorAll("#writingViewToggle .view-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#writingViewToggle .view-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.writingView = btn.getAttribute("data-wview");
      state.writingSingleIndex = 0;
      renderWritingView();
    });
  });

  // Status filter
  document.getElementById("statusFilter").addEventListener("change", (e) => {
    state.statusFilter = e.target.value;
    state.singleIndex = 0;
    renderQuizView();
  });

  // Reset buttons
  document.getElementById("resetUnitBtn").addEventListener("click", () => {
    if (state.unit === "all") {
      if (confirm(`Xóa tiến độ của ${PART_NAMES[state.part]} trên cả 14 bài?`)) {
        const pTarget = `_p${state.part}_`;
        Object.keys(state.progress).forEach((k) => {
          if (state.part === "all" || k.includes(pTarget)) delete state.progress[k];
        });
        saveProgress();
        renderQuizView();
      }
      return;
    }
    const prefix = `u${state.unit}_`;
    Object.keys(state.progress).forEach((k) => {
      if (k.startsWith(prefix)) delete state.progress[k];
    });
    saveProgress();
    renderQuizView();
  });

  document.getElementById("resetAllBtn").addEventListener("click", () => {
    if (confirm("Xóa toàn bộ tiến độ làm bài của cả 14 Unit?")) {
      state.progress = {};
      saveProgress();
      renderQuizView();
    }
  });

  // Stats scope buttons
  document.querySelectorAll(".scope-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".scope-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.statsScope = btn.getAttribute("data-scope");
      renderStats56();
    });
  });

  document.getElementById("wordSearchInput").addEventListener("input", renderStats56);

  // Close modals
  document.getElementById("imgModalClose").addEventListener("click", () => {
    document.getElementById("imgModal").hidden = true;
  });
  document.getElementById("imgModal").addEventListener("click", (e) => {
    if (e.target.id === "imgModal") e.target.hidden = true;
  });
  document.getElementById("wordModalClose").addEventListener("click", () => {
    document.getElementById("wordModal").hidden = true;
  });
  document.getElementById("wordModal").addEventListener("click", (e) => {
    if (e.target.id === "wordModal") e.target.hidden = true;
  });

  // Init
  renderQuizView();
})();
