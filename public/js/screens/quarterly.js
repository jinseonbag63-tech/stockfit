// 종목 분석 화면의 "분기 실적 추이" 카드: 최근 8개 분기 매출·영업이익·순이익과 1년 전 같은 분기 대비
// 계산은 서버(src/sources/dart.js getQuarterly)가 하고, 여기서는 그리기만 해요. 종목 분석 결과를 그린 뒤 따로 불러와요.
// 초보자 모드: 결론 한 줄 + 영업이익 막대그래프 / 전문가 모드: 분기별 숫자 표와 계산 방법
// app.js가 initQuarterly({ $, esc, api })로 필요한 도구를 넘겨줘요.

let $, esc, api;
let seq = 0; // 다른 종목을 연달아 검색했을 때 늦게 온 결과는 버림
let last = null, resizeTimer; // 화면 폭이 바뀌면 그래프를 다시 그림

const label = x => `${String(x.year).slice(2)}년 ${x.q}분기`;
// 원 → 조·억 원 (음수 포함)
const won = v => {
  if (v == null) return '-';
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  return a >= 1e12 ? `${s}${(a / 1e12).toLocaleString(undefined, { maximumFractionDigits: 1 })}조 원`
    : `${s}${Math.round(a / 1e8).toLocaleString()}억 원`;
};
const pct = v => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);
const chg = v => (v > 0 ? 'up' : v < 0 ? 'down' : '');
// 1년 전 대비: 손실이 끼면 % 대신 흑자·적자 전환
const vsPrev = (cur, prev, y) => {
  if (cur == null || prev == null) return '<td class="num">-</td>';
  if (prev > 0 && cur < 0) return '<td class="num chg down">적자 전환</td>';
  if (prev <= 0 && cur > 0) return '<td class="num chg up">흑자 전환</td>';
  if (prev <= 0 && cur <= 0) return '<td class="num chg down">적자 지속</td>';
  return `<td class="num chg ${chg(y)}">${pct(y)}</td>`;
};

export function initQuarterly(deps) {
  ({ $, esc, api } = deps);
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (last && !$('qtrBody').hidden) $('qtrChart').innerHTML = chart(last.quarters); }, 200);
  });
}

export async function loadQuarterly(code) {
  const my = ++seq;
  $('qtrBody').hidden = true;
  $('qtrSource').textContent = '';
  $('qtrStatus').hidden = false;
  $('qtrStatus').textContent = '분기 실적을 불러오는 중이에요…';
  try {
    const d = await api(`/api/quarterly?q=${encodeURIComponent(code)}`);
    if (my !== seq) return;
    if (!d.quarters?.length) { $('qtrStatus').textContent = '분기 실적 데이터를 찾지 못했어요.'; return; }
    render(d);
  } catch (e) {
    if (my === seq) $('qtrStatus').textContent = e.message;
  }
}

// 최근 분기 영업이익을 1년 전 같은 분기와 비교한 결론 한 줄
function summary(d) {
  const x = d.quarters[d.quarters.length - 1];
  const cur = x.operatingIncome, prev = x.prev?.operatingIncome;
  const head = `최근 발표된 <strong>${esc(label(x))}</strong> 영업이익은 <strong>${won(cur)}</strong>`;
  if (cur == null) return `최근 발표된 <strong>${esc(label(x))}</strong>의 영업이익 정보가 없어요.`;
  if (prev == null) return `${head}이에요. 1년 전 같은 분기 자료가 없어 비교하지 못했어요.`;
  if (prev <= 0 && cur > 0) return `${head}으로, 1년 전 같은 분기의 손실에서 <b class="chg up">이익으로 돌아섰어요(흑자 전환)</b>.`;
  if (prev > 0 && cur < 0) return `${head}으로, 1년 전 같은 분기 이익에서 <b class="chg down">손실로 바뀌었어요(적자 전환)</b>.`;
  if (prev <= 0 && cur <= 0) return `${head}으로, 1년 전 같은 분기에 이어 <b class="chg down">손실이 계속되고 있어요</b>.`;
  const y = x.yoy.operatingIncome;
  const word = Math.abs(y) < 3 ? '비슷해요' : y > 0 ? '늘었어요' : '줄었어요';
  return `${head}으로, 1년 전 같은 분기보다 <b class="chg ${chg(y)}">${pct(y)} ${word}</b>.`;
}

function render(d) {
  last = d;
  $('qtrStatus').hidden = true;
  $('qtrBody').hidden = false;
  $('qtrSource').textContent = `${d.fsType} 기준 · 최근 ${d.quarters.length}개 분기`;
  $('qtrSummary').innerHTML = summary(d);
  $('qtrChart').innerHTML = chart(d.quarters);
  $('qtrRows').innerHTML = [...d.quarters].reverse().map(x => `<tr>
      <td><strong>${esc(label(x))}</strong></td>
      <td class="num">${won(x.revenue)}</td>
      <td class="num">${won(x.operatingIncome)}</td>
      <td class="num">${x.margin == null ? '-' : `${x.margin.toFixed(1)}%`}</td>
      <td class="num">${won(x.netIncome)}</td>
      ${vsPrev(x.revenue, x.prev?.revenue, x.yoy?.revenue)}
      ${vsPrev(x.operatingIncome, x.prev?.operatingIncome, x.yoy?.operatingIncome)}</tr>`).join('');
  $('qtrFine').textContent = `${d.source}. 분기 값은 누적 실적의 차이로 계산했고, 4분기는 연간 실적에서 3분기까지의 누적을 뺀 값이에요. `
    + '계절에 따라 실적이 달라지는 회사가 많아서 직전 분기가 아니라 1년 전 같은 분기와 비교해요. 손실이 낀 분기는 % 대신 흑자·적자 전환으로 보여줘요. '
    + '분기가 끝나고 보고서가 나오기까지 약 45일 걸려요. 적합도 점수에는 쓰지 않는 참고 정보예요.';
}

// 분기별 영업이익 막대 (손실은 아래로). 막대 위에 금액, 아래에 분기(두 줄)
// 카드 폭을 그대로 그림 폭으로 써서 휴대폰에서도 글자가 작아지지 않게 해요
function chart(qs) {
  const W = Math.max(300, Math.round($('qtrChart').clientWidth || 640)), H = 220, top = 26, bottom = 52;
  const gap = W < 480 ? 6 : 14;
  const vals = qs.map(x => x.operatingIncome ?? 0);
  const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
  const span = hi - lo || 1;
  const y = v => top + ((hi - v) / span) * (H - top - bottom);
  const bw = (W - gap * (qs.length + 1)) / qs.length;
  const zero = y(0);
  const bars = qs.map((x, i) => {
    const v = x.operatingIncome, bx = gap + i * (bw + gap);
    const yy = v == null ? zero : Math.min(y(v), zero), h = v == null ? 0 : Math.max(1, Math.abs(y(v) - zero));
    const cls = v == null ? 'none' : v < 0 ? 'loss' : 'op';
    const ty = v == null ? zero - 6 : v < 0 ? yy + h + 13 : yy - 6;
    return `<rect class="${cls}" x="${bx.toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3">
        <title>${esc(label(x))} 영업이익 ${won(v)}</title></rect>
      <text class="val" x="${(bx + bw / 2).toFixed(1)}" y="${ty.toFixed(1)}">${v == null ? '-' : won(v).replace(' 원', '')}</text>
      <text class="lab" x="${(bx + bw / 2).toFixed(1)}" y="${H - 22}"><tspan>${String(x.year).slice(2)}년</tspan><tspan x="${(bx + bw / 2).toFixed(1)}" dy="14">${x.q}분기</tspan></text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="분기별 영업이익 막대그래프">
    <line class="zero" x1="0" x2="${W}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}"/>${bars}</svg>`;
}
