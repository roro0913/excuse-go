/* ============================================================
   핑계GO — 화면 동작
   ============================================================ */
(function () {
  'use strict';

  const D = window.EXCUSE_DATA;
  const Engine = window.ExcuseEngine;
  const ANALYTICS = window.ANALYTICS_CONFIG || {};

  const PREF_KEY = 'excuseGo.prefs.v1';
  const COOKING_LINES = [
    '핑계 반죽하는 중…',
    '엄마 레이더 회피 경로 계산 중…',
    '디테일 소품 챙기는 중…',
    '카톡 말투 다듬는 중…',
    '들킬 확률 측정 중…',
    '변명을 핑계답게 굽는 중…'
  ];

  const state = {
    audience: 'family',
    tone: 'polite',
    used: new Set(),
    lastText: '',
    lastCards: []
  };

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const $ = (id) => document.getElementById(id);

  const dom = {
    situation: $('situation'),
    counter: $('counter'),
    clearBtn: $('clearBtn'),
    presetGroup: $('presetGroup'),
    audienceGroup: $('audienceGroup'),
    toneGroup: $('toneGroup'),
    safety: $('safety'),
    generateBtn: $('generateBtn'),
    ctaLabel: document.querySelector('#generateBtn .cta-label'),
    cooking: $('cooking'),
    cookingText: $('cookingText'),
    results: $('results'),
    resultsTitle: $('resultsTitle'),
    resultsMeta: $('resultsMeta'),
    cards: $('cards'),
    copyAllBtn: $('copyAllBtn'),
    againBtn: $('againBtn'),
    editBtn: $('editBtn'),
    toast: $('toast')
  };

  /* ---------- 분석(GA4) ---------- */
  function initAnalytics() {
    if (!ANALYTICS.ga4Id) {
      if (ANALYTICS.debug) console.info('[핑계GO] ANALYTICS_CONFIG.ga4Id 가 비어 있어 분석은 꺼져 있습니다.');
      return;
    }
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ANALYTICS.ga4Id);
    document.head.appendChild(script);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', ANALYTICS.ga4Id, { anonymize_ip: true });
  }

  function track(name, params) {
    if (!ANALYTICS.ga4Id || typeof window.gtag !== 'function') return;
    window.gtag('event', name, params || {});
  }

  /* ---------- 토스트 ---------- */
  let toastTimer = null;
  function toast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add('is-show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => dom.toast.classList.remove('is-show'), 2200);
  }

  /* ---------- 환경설정 기억 ---------- */
  function loadPrefs() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(PREF_KEY) || '{}');
      if (saved.audience && D.audiences.some((a) => a.id === saved.audience)) state.audience = saved.audience;
      if (saved.tone && D.tones.some((t) => t.id === saved.tone)) state.tone = saved.tone;
    } catch (e) { /* 저장소를 못 쓰는 환경은 그냥 넘어간다 */ }
  }

  function savePrefs() {
    try {
      window.localStorage.setItem(PREF_KEY, JSON.stringify({ audience: state.audience, tone: state.tone }));
    } catch (e) { /* 무시 */ }
  }

  /* ---------- 선택 UI ---------- */
  function renderPresets() {
    dom.presetGroup.innerHTML = '';
    D.presets.forEach((preset) => {
      const btn = el('button', 'chip', preset.emoji + ' ' + preset.label);
      btn.type = 'button';
      btn.dataset.preset = preset.id;
      btn.addEventListener('click', () => applyPreset(preset));
      dom.presetGroup.appendChild(btn);
    });
  }

  function renderAudiences() {
    dom.audienceGroup.innerHTML = '';
    D.audiences.forEach((audience) => {
      const btn = el('button', 'seg-btn');
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.dataset.id = audience.id;
      btn.appendChild(el('span', 'ico', audience.emoji));
      btn.appendChild(el('span', 'seg-label', audience.label));
      btn.addEventListener('click', () => {
        state.audience = audience.id;
        syncSelection();
        savePrefs();
      });
      dom.audienceGroup.appendChild(btn);
    });
  }

  function renderTones() {
    dom.toneGroup.innerHTML = '';
    D.tones.forEach((tone) => {
      const btn = el('button', 'tone-btn');
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.dataset.id = tone.id;
      if (tone.id === 'chaos') btn.classList.add('tone-chaos');
      const top = el('span', 'tone-top');
      top.appendChild(el('span', 'ico', tone.emoji));
      top.appendChild(el('span', '', tone.label));
      btn.appendChild(top);
      btn.appendChild(el('span', 'tone-desc', tone.desc));
      btn.addEventListener('click', () => {
        state.tone = tone.id;
        syncSelection();
        savePrefs();
      });
      dom.toneGroup.appendChild(btn);
    });
  }

  function syncSelection() {
    Array.prototype.forEach.call(dom.audienceGroup.children, (btn) => {
      btn.setAttribute('aria-checked', String(btn.dataset.id === state.audience));
    });
    Array.prototype.forEach.call(dom.toneGroup.children, (btn) => {
      btn.setAttribute('aria-checked', String(btn.dataset.id === state.tone));
    });
  }

  /* ---------- 프리셋 ---------- */
  function applyPreset(preset) {
    dom.situation.value = preset.text;
    state.audience = preset.audience;
    state.used = new Set();
    updateCounter();
    syncSelection();
    savePrefs();
    Array.prototype.forEach.call(dom.presetGroup.children, (chip) => {
      chip.classList.toggle('is-active', chip.dataset.preset === preset.id);
    });
    track('preset_click', { preset: preset.id, audience: preset.audience });
    generate();
  }

  /* ---------- 안전 확인 ---------- */
  function checkSafety(text) {
    const lower = text.toLowerCase();
    const has = (list) => list.some((word) => lower.indexOf(word) !== -1);
    if (has(D.safety.selfHarm)) return 'care';
    if (has(D.safety.illegal)) return 'illegal';
    return null;
  }

  function showSafety(kind) {
    dom.safety.hidden = false;
    dom.safety.className = 'safety' + (kind === 'care' ? ' is-care' : '');
    dom.safety.innerHTML = '';

    if (kind === 'care') {
      dom.safety.appendChild(el('p', 'safety-title', '지금 많이 힘드신 것 같아요'));
      const body = el('p', 'safety-body');
      body.appendChild(document.createTextNode('이 앱은 웃자고 만든 도구라 이런 상황엔 도움이 되지 못해요. 혼자 두지 마시고 '));
      const link = el('a', '', '109 (자살예방상담전화)');
      link.href = 'tel:109';
      body.appendChild(link);
      body.appendChild(document.createTextNode('로 연락해 보세요. 24시간 열려 있고, 곁에 있는 사람에게 말해도 괜찮아요.'));
      dom.safety.appendChild(body);
      return;
    }

    dom.safety.appendChild(el('p', 'safety-title', '잠깐, 이건 도와드릴 수 없어요'));
    dom.safety.appendChild(el('p', 'safety-body', '불법이나 다른 사람에게 피해를 주는 일에 쓰는 핑계는 만들어 드리지 않아요. 대신 오늘의 일상적인 눈치 상황에 쓸 멘트만 준비할게요.'));
  }

  function hideSafety() {
    dom.safety.hidden = true;
    dom.safety.innerHTML = '';
    dom.safety.className = 'safety';
  }

  /* ---------- 생성 ---------- */
  let cookingTimer = null;
  let cookingIndex = 0;
  let busy = false;

  function startCooking() {
    dom.results.hidden = true;
    dom.cooking.hidden = false;
    cookingIndex = 0;
    dom.cookingText.textContent = COOKING_LINES[0];
    dom.generateBtn.disabled = true;
    dom.ctaLabel.textContent = '핑계 굽는 중…';
    window.clearInterval(cookingTimer);
    cookingTimer = window.setInterval(() => {
      cookingIndex = (cookingIndex + 1) % COOKING_LINES.length;
      dom.cookingText.textContent = COOKING_LINES[cookingIndex];
    }, 320);
  }

  function stopCooking() {
    window.clearInterval(cookingTimer);
    dom.cooking.hidden = true;
    dom.generateBtn.disabled = false;
    dom.ctaLabel.textContent = '핑계 3개 뽑기';
  }

  function generate() {
    if (busy) return;
    const text = dom.situation.value.trim();

    if (!text) {
      dom.situation.classList.remove('shake');
      void dom.situation.offsetWidth;
      dom.situation.classList.add('shake');
      dom.situation.focus();
      toast('상황을 한 줄만 적어 주세요 🙏');
      return;
    }

    const risk = checkSafety(text);
    if (risk === 'care') {
      showSafety('care');
      dom.results.hidden = true;
      dom.cooking.hidden = true;
      toast('잠깐 쉬어가도 괜찮아요');
      return;
    }
    if (risk === 'illegal') {
      showSafety('illegal');
    } else {
      hideSafety();
    }

    state.lastText = text;
    busy = true;
    startCooking();

    const audienceLabel = (D.audiences.find((a) => a.id === state.audience) || {}).label || '';
    const toneLabel = (D.tones.find((t) => t.id === state.tone) || {}).label || '';

    window.setTimeout(() => {
      try {
        const result = Engine.generate({
          text: text,
          audience: state.audience,
          tone: state.tone,
          exclude: state.used,
          genericOnly: risk === 'illegal'
        });

        state.used = result.used;
        state.lastCards = result.cards;

        renderResults(result.cards, text, audienceLabel, toneLabel);
        track('excuse_generate', {
          audience: state.audience,
          tone: state.tone,
          length: text.length,
          generic_only: risk === 'illegal'
        });

        if (window.innerWidth < 720) {
          dom.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } catch (error) {
        console.error('[핑계GO] 생성 중 오류', error);
        toast('핑계를 굽다가 탔어요. 다시 한 번 눌러 주세요 🔥');
      } finally {
        busy = false;
        stopCooking();
      }
    }, 720);
  }

  /* ---------- 결과 렌더링 ---------- */
  function renderResults(cards, text, audienceLabel, toneLabel) {
    dom.resultsTitle.textContent = audienceLabel + '에게 던질 핑계 3종';
    dom.resultsMeta.innerHTML = '';
    dom.resultsMeta.appendChild(document.createTextNode('"' + text + '" · '));
    const strong = el('span', 'situation-quote', toneLabel);
    dom.resultsMeta.appendChild(strong);
    if (state.tone === 'chaos') {
      dom.resultsMeta.appendChild(document.createTextNode(' · 🤪 상황은 잊고 병맛으로 갑니다'));
    }

    dom.cards.innerHTML = '';
    cards.forEach((card, index) => {
      dom.cards.appendChild(buildCardElement(card, index));
    });

    dom.results.hidden = false;
    window.requestAnimationFrame(() => {
      Array.prototype.forEach.call(dom.cards.children, (node, i) => {
        node.style.animationDelay = (i * 80) + 'ms';
      });
    });
  }

  function buildCardElement(card, index) {
    const article = el('article', 'card flavor-' + card.flavor);

    const head = el('div', 'card-head');
    head.appendChild(el('span', 'flavor', card.flavorEmoji + ' ' + card.flavorLabel));
    head.appendChild(el('span', 'card-rank', String(index + 1).padStart(2, '0')));
    article.appendChild(head);

    article.appendChild(el('h3', 'card-title', card.title));

    const strategy = el('p', 'card-strategy');
    strategy.appendChild(el('b', '', '한 줄 전략 '));
    strategy.appendChild(document.createTextNode(card.strategy));
    article.appendChild(strategy);

    article.appendChild(el('div', 'bubble', card.message));

    const meters = el('div', 'meters');
    meters.appendChild(buildMeter('risk', '들킬 확률', card.risk, card.riskLabel));
    meters.appendChild(buildMeter('pers', '설득력', card.persuasion, card.persuasionLabel));
    article.appendChild(meters);

    const tips = el('div', 'tips');
    tips.appendChild(el('p', 'tips-title', '🛡️ 예상 후속 질문 방어 팁'));
    const list = el('ul');
    card.tips.forEach((tip) => list.appendChild(el('li', '', tip)));
    tips.appendChild(list);
    article.appendChild(tips);

    const copyBtn = el('button', 'copy-btn', '📋 멘트 복사');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(card.message);
      if (ok) {
        copyBtn.classList.add('is-done');
        copyBtn.textContent = '복사됨 ✓ 카톡에 붙여넣으세요';
        toast('복사 완료! 이제 카톡에 붙여넣으면 돼요 ✨');
        track('copy_message', { flavor: card.flavor, tone: state.tone });
        window.setTimeout(() => {
          copyBtn.classList.remove('is-done');
          copyBtn.textContent = '📋 멘트 복사';
        }, 2600);
      } else {
        toast('복사가 안 됐어요. 손으로 긁어서 복사해 주세요 🙏');
      }
    });
    article.appendChild(copyBtn);

    return article;
  }

  function buildMeter(kind, label, value, labelText) {
    const wrap = el('div', 'meter meter-' + kind);
    const head = el('div', 'meter-head');
    head.appendChild(el('span', '', label));
    head.appendChild(el('b', '', value + '% · ' + labelText));
    wrap.appendChild(head);
    const bar = el('div', 'bar');
    const fill = el('i');
    fill.style.width = value + '%';
    bar.appendChild(fill);
    wrap.appendChild(bar);
    return wrap;
  }

  /* ---------- 복사 ---------- */
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* 아래 폴백으로 */ }

    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-2000px';
    area.style.left = '-2000px';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  /* ---------- 입력 보조 ---------- */
  function updateCounter() {
    dom.counter.textContent = dom.situation.value.length + ' / 120';
  }

  function resetInputs() {
    dom.situation.value = '';
    state.used = new Set();
    dom.results.hidden = true;
    dom.cooking.hidden = true;
    hideSafety();
    Array.prototype.forEach.call(dom.presetGroup.children, (chip) => chip.classList.remove('is-active'));
    updateCounter();
    dom.situation.focus();
  }

  /* ---------- 이벤트 연결 ---------- */
  function bind() {
    dom.situation.addEventListener('input', () => {
      updateCounter();
      state.used = new Set();
      Array.prototype.forEach.call(dom.presetGroup.children, (chip) => chip.classList.remove('is-active'));
    });

    dom.situation.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        generate();
      }
    });

    document.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && document.activeElement !== dom.situation) {
        event.preventDefault();
        generate();
      }
    });

    dom.generateBtn.addEventListener('click', generate);

    dom.againBtn.addEventListener('click', () => {
      generate();
      track('regenerate', { audience: state.audience, tone: state.tone });
    });

    dom.editBtn.addEventListener('click', () => {
      dom.situation.focus();
      dom.situation.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    dom.clearBtn.addEventListener('click', resetInputs);

    dom.copyAllBtn.addEventListener('click', async () => {
      if (!state.lastCards.length) return;
      const ok = await copyText(Engine.toPlainText({ text: state.lastText, cards: state.lastCards }));
      toast(ok ? '세 개 한 번에 복사했어요 📄' : '복사가 안 됐어요 🙏');
      if (ok) track('copy_all', { count: state.lastCards.length });
    });
  }

  /* ---------- 시작 ---------- */
  function init() {
    initAnalytics();
    loadPrefs();
    renderPresets();
    renderAudiences();
    renderTones();
    syncSelection();
    updateCounter();
    bind();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
