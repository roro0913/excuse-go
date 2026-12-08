/* ============================================================
   핑계GO — 생성 엔진
   입력 문장 → 상황 인식 → 3가지 결의 핑계 카드
   서버도 API 키도 없이 브라우저에서만 동작합니다.
   ============================================================ */
(function () {
  'use strict';

  const D = window.EXCUSE_DATA;

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const rint = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

  const FLAVOR_ORDER = ['safe', 'detail', 'bold'];

  /* 톤·상대·결에 따라 들킬 확률과 설득력이 달라진다 */
  const AUDIENCE_RISK = { family: 10, boss: 2, friend: 0, lover: 4 };
  const TONE_RISK = { polite: -3, playful: 3, urgent: -2, bold: 6 };
  const FLAVOR_RISK = { safe: -2, detail: 0, bold: 6 };
  const TONE_PERSUASION = { polite: 2, playful: -4, urgent: 1, bold: -2 };

  /* 상황 태그별 무게 — "늦게 답장"처럼 두 태그가 겹칠 때 진짜 의도를 고른다 */
  const CAT_WEIGHT = {
    family: 1.15, hide: 1.1, trip: 1.05, dinner: 1.05, late: 0.95, cancel: 1.05,
    lover: 1.15, reply: 1.25, event: 1.05, money: 1.05, sick: 0.95, tired: 0.9,
    study: 1.0, pet: 1.05, home: 1.05
  };

  /* 입력 문장에서 상황 태그를 읽어낸다 */
  function analyze(text) {
    const source = String(text || '').toLowerCase();
    const cats = new Set();
    const hits = {};

    Object.keys(D.lexicon).forEach((cat) => {
      D.lexicon[cat].forEach((word) => {
        if (source.indexOf(word.toLowerCase()) !== -1) {
          cats.add(cat);
          if (!hits[cat]) hits[cat] = [];
          hits[cat].push(word);
        }
      });
    });

    if (cats.size === 0) cats.add('any');
    return { cats: cats, hits: hits };
  }

  /* 받침 유무에 따라 조사를 맞춘다 (부산으로 / 제주로) */
  const CITY_RE = new RegExp('(' + D.slots.city.join('|') + ')(으로|로)', 'g');

  function hasBatchim(word) {
    const code = word.charCodeAt(word.length - 1);
    if (code < 0xac00 || code > 0xd7a3) return false;
    return (code - 0xac00) % 28 !== 0;
  }

  function fixParticles(text) {
    return text.replace(CITY_RE, (whole, city) => city + (hasBatchim(city) ? '으로' : '로'));
  }

  /* 슬롯 채우기 — 카드 하나 안에서는 같은 이름·장소로 유지된다 */
  function fillSlots(template, memory) {
    const filled = String(template).replace(/\{(\w+)\}/g, (whole, key) => {
      if (!D.slots[key]) return whole;
      if (!memory[key]) memory[key] = pick(D.slots[key]);
      return memory[key];
    });
    return fixParticles(filled);
  }

  function scoreScenario(scenario, cats) {
    let score = 0;
    scenario.cats.forEach((cat) => {
      if (cat === 'any') return;
      if (cats.has(cat)) {
        score += 2 * (CAT_WEIGHT[cat] || 1);
      }
    });
    return score;
  }

  function riskLabel(value) {
    if (value < 20) return '매우 낮음';
    if (value < 35) return '낮음';
    if (value < 55) return '중간';
    if (value < 75) return '높음';
    return '아주 높음';
  }

  function persuasionLabel(value) {
    if (value >= 88) return '매우 높음';
    if (value >= 75) return '높음';
    if (value >= 60) return '중간';
    return '낮음';
  }

  /**
   * 후보 고르기
   * 1) 같은 결 + 가장 관련 높은 것  2) 같은 결 + 관련 있는 것
   * 3) 다른 결 + 가장 관련 높은 것  4) 다른 결 + 관련 있는 것  5) 남은 것
   * 관련도를 먼저 지키고, 그 안에서 무작위로 골라 매번 다른 조합이 나온다.
   */
  function chooseCandidate(pool, flavor, state, cats) {
    const fresh = pool.filter((sc) => !state.usedIds.has(sc.id));
    if (!fresh.length) return null;

    const ranked = fresh
      .map((sc) => ({ scenario: sc, score: scoreScenario(sc, cats) }))
      .sort((a, b) => b.score - a.score);

    const topScore = ranked[0].score;
    const relevant = ranked.filter((x) => x.score > 0);
    const sameFlavor = ranked.filter((x) => x.scenario.flavor === flavor);
    const flavorTop = sameFlavor.length ? sameFlavor[0].score : 0;
    const tiers = [
      sameFlavor.filter((x) => x.score > 0 && x.score >= flavorTop - 0.05),
      sameFlavor.filter((x) => x.score > 0),
      sameFlavor,
      relevant,
      ranked.filter((x) => x.score >= topScore && topScore > 0)
    ];

    for (let i = 0; i < tiers.length; i += 1) {
      const tier = tiers[i];
      if (tier.length) {
        return pick(tier.slice(0, 4)).scenario;
      }
    }
    return pick(ranked.slice(0, 4)).scenario;
  }

  function takeUnique(list, used, memoryKey) {
    const pool = list.filter((line) => !used[memoryKey].has(line));
    const chosen = pick(pool.length ? pool : list);
    used[memoryKey].add(chosen);
    return chosen;
  }

  function buildCard(scenario, options, usedLines) {
    const { audience, tone } = options;
    const isChaos = scenario.flavor === 'chaos';
    const register = (D.audiences.find((a) => a.id === audience) || D.audiences[0]).register;
    const frameSet = isChaos
      ? (D.chaosFrames[audience] || D.chaosFrames.family)
      : (D.frames[audience] || D.frames.family);
    const frame = isChaos ? frameSet : (frameSet[tone] || frameSet.polite);

    const memory = {};
    const body = fillSlots(pick(scenario.bodies), memory);
    /* 본문이 이미 호칭으로 시작하면 도입 문장은 생략한다 */
    const bodyHasAddress = /^(엄마|아빠|어머니|자기야|팀장님|사장님|야)[,\s]/.test(body);
    const opener = bodyHasAddress ? '' : takeUnique(frame.openers, usedLines, 'openers');
    const tailOptions = frame.tails.filter((line) => body.indexOf(line) === -1);
    const tail = tailOptions.length ? takeUnique(tailOptions, usedLines, 'tails') : '';
    const message = [opener, body, tail].filter(Boolean).join('\n');

    const risk = isChaos
      ? rint(94, 99)
      : clamp(
          scenario.risk +
            (AUDIENCE_RISK[audience] || 0) +
            (TONE_RISK[tone] || 0) +
            (FLAVOR_RISK[scenario.flavor] || 0) +
            rint(-4, 4),
          8,
          92
        );
    const persuasion = isChaos
      ? rint(2, 9)
      : clamp(scenario.persuasion + (TONE_PERSUASION[tone] || 0) + rint(-3, 3), 45, 97);

    return {
      id: scenario.id,
      title: scenario.title,
      strategy: scenario.strategy,
      flavor: scenario.flavor,
      flavorLabel: (D.flavors[scenario.flavor] || {}).label || '',
      flavorEmoji: (D.flavors[scenario.flavor] || {}).emoji || '',
      flavorDesc: (D.flavors[scenario.flavor] || {}).desc || '',
      message: message,
      risk: risk,
      riskLabel: riskLabel(risk),
      persuasion: persuasion,
      persuasionLabel: persuasionLabel(persuasion),
      tips: scenario.tips.map((tip) => fillSlots(tip, memory)),
      register: register
    };
  }

  /**
   * @param {Object} options
   * @param {string} options.text       상황 입력
   * @param {string} options.audience   family | boss | friend | lover
   * @param {string} options.tone       polite | playful | urgent | bold
   * @param {Set}    [options.exclude]  이미 보여준 시나리오 id
   * @param {boolean}[options.genericOnly] 안전 안내 시 범용 시나리오만 사용
   */
  function generate(options) {
    const text = options.text || '';
    const audience = options.audience || 'family';
    const tone = options.tone || 'polite';
    const exclude = options.exclude instanceof Set ? options.exclude : new Set();
    const ctx = analyze(text);

    /* 🤪 황당 모드: 상황과 상관없이 병맛 핑계 3개 */
    if (tone === 'chaos') {
      const chaosPool = D.chaos.filter((sc) => sc.aud.indexOf(audience) !== -1);
      let usable = chaosPool.filter((sc) => !exclude.has(sc.id));
      let usedIds = new Set(exclude);
      if (usable.length < 3) {
        usedIds = new Set();
        usable = chaosPool.slice();
      }
      const shuffled = usable.slice().sort(() => Math.random() - 0.5).slice(0, 3);
      const usedLines = { openers: new Set(), tails: new Set() };
      const chaosCards = shuffled.map((sc) => {
        usedIds.add(sc.id);
        return buildCard(
          { id: sc.id, title: sc.title, strategy: sc.strategy, flavor: 'chaos', risk: 99, persuasion: 3, bodies: sc.bodies, tips: sc.tips },
          { audience: audience, tone: tone },
          usedLines
        );
      });
      return { cards: chaosCards, ctx: ctx, used: usedIds, chaos: true };
    }

    let pool = D.scenarios.filter((sc) => sc.aud.indexOf(audience) !== -1);
    if (options.genericOnly) {
      const generic = pool.filter((sc) => sc.cats.indexOf('any') !== -1);
      if (generic.length) pool = generic;
    }

    const state = { usedIds: new Set(exclude) };
    const usedLines = { openers: new Set(), tails: new Set() };
    const cards = [];

    FLAVOR_ORDER.forEach((flavor) => {
      let scenario = chooseCandidate(pool, flavor, state, ctx.cats);
      if (!scenario) {
        state.usedIds = new Set();
        usedLines.openers = new Set();
        usedLines.tails = new Set();
        scenario = chooseCandidate(pool, flavor, state, ctx.cats);
      }
      if (!scenario) return;

      state.usedIds.add(scenario.id);
      cards.push(buildCard(scenario, { audience, tone }, usedLines));
    });

    return { cards: cards, ctx: ctx, used: state.usedIds };
  }

  /* 결과 전체를 텍스트로 (전체 복사 기능) */
  function toPlainText(payload) {
    const lines = [];
    lines.push('🎭 핑계GO — 오늘의 핑계 3종');
    lines.push('상황: ' + payload.text);
    lines.push('');
    payload.cards.forEach((card, i) => {
      lines.push((i + 1) + '. [' + card.flavorLabel + '] ' + card.message.replace(/\n/g, ' / '));
      lines.push('   → ' + card.strategy + ' (들킬 확률 ' + card.risk + '%)');
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  window.ExcuseEngine = {
    analyze: analyze,
    generate: generate,
    riskLabel: riskLabel,
    persuasionLabel: persuasionLabel,
    toPlainText: toPlainText
  };
})();
