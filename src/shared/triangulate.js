// 三斜求積の共通部品（F-028）。ざっくり地積（gerupon-lgtm/zakkuri）ZC-0.3.0 の src/core/triangulate.js を移したもの。サクズ側を正典とし、直すときはざっくり地積にも反映する（C-05b）
// L-05 三角形への分割と対角線の入れ替え。DOMに触らない純粋な計算
import { signedArea, area } from "./geometry.js";
import { chooseBase } from "./sansha.js";

// 一直線とみなす許容（線の長さに対する、はみ出しの割合）。手でなぞって調整した座標の、計算の端数（1e-7m程度）を吸収する
export const COLLINEAR_TOL = 1e-5;
const triCross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const angleAt = (p, a, b) => { const v1 = { x: a.x - p.x, y: a.y - p.y }, v2 = { x: b.x - p.x, y: b.y - p.y }; const c = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1); return Math.acos(Math.max(-1, Math.min(1, c))); };
const minAngle = (a, b, c) => Math.min(angleAt(a, b, c), angleAt(b, c, a), angleAt(c, a, b));

/** 点 p が三角形 abc（向きは正）の内側か辺上にあるか */
function inTri(p, a, b, c, eps) {
  return triCross(a, b, p) >= -eps && triCross(b, c, p) >= -eps && triCross(c, a, p) >= -eps;
}

/**
 * 耳切り法。各段階で、最小内角が最も大きい耳を選ぶ。
 * @returns {[number,number,number][]} 頂点番号の組（多角形と同じ向き）。分割できないときは null
 */
export function triangulate(pts) {
  const n = pts.length; if (n < 3) return null;
  const sgn = Math.sign(signedArea(pts)) || 1;
  const P = pts.map((p) => ({ x: p.x * sgn, y: p.y })); // 反時計回りとして扱えるよう、時計回りなら x を反転
  const scale = Math.max(...pts.map((p) => Math.abs(p.x)), ...pts.map((p) => Math.abs(p.y)), 1);
  const eps = 1e-12 * scale * scale;
  const idx = [...Array(n).keys()], tris = [];
  while (idx.length > 3) {
    let best = null;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i - 1 + idx.length) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = P[ia], b = P[ib], c = P[ic];
      const cr = triCross(a, b, c);
      if (cr <= eps) continue; // 凸でない（一直線上を含む）
      let ok = true;
      for (const j of idx) { if (j === ia || j === ib || j === ic) continue; const q = P[j];
        if ((q.x === a.x && q.y === a.y) || (q.x === c.x && q.y === c.y)) continue;
        if (inTri(q, a, b, c, eps)) { ok = false; break; } }
      if (!ok) continue;
      const m = minAngle(a, b, c);
      if (!best || m > best.m + 1e-12) best = { i, m, t: [ia, ib, ic] };
    }
    if (!best) { // 一直線上の頂点しか残っていないなど。面積0の三角形で埋める
      const i = idx.findIndex((_, k) => triCross(P[idx[(k - 1 + idx.length) % idx.length]], P[idx[k]], P[idx[(k + 1) % idx.length]]) >= -eps);
      if (i < 0) return null;
      best = { i, t: [idx[(i - 1 + idx.length) % idx.length], idx[i], idx[(i + 1) % idx.length]] };
    }
    tris.push(best.t); idx.splice(best.i, 1);
  }
  tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

/**
 * 三角形の数がいちばん少ない分け方（SZ-0.6.3。三斜の「シンプル」）。
 * 外周の辺の上に一直線に並ぶ頂点（例: L字の内側の角から延びる線上の点）を、三角形の辺の途中に置くことを許す。
 * 一直線の3点でできる面積0の三角形は数えず、結果からも除く。数が同じなら、最小の角がいちばん大きい分け方を選ぶ。
 * 例: 2つの長方形を合わせたL字 → 長方形ごとに対角線1本ずつ（三角形4つ）。
 * 頂点が多すぎるとき（120を超える）や分けられないときは triangulate（耳切り法）に任せる。
 * @returns {[number,number,number][]} 頂点番号の組（多角形と同じ向き）
 */
export function triangulateFewest(pts) {
  return triangulateBest(pts, (x, y) => x.c < y.c || (x.c === y.c && x.m > y.m + 1e-12));
}

/**
 * 三斜の誤差がいちばん少ない分け方（SZ-0.6.4。三斜の「誤差が少ない」）。
 * まず三角形の数がいちばん少ない分け方に絞り（SZ-0.6.8〜。数を増やしてまで誤差を減らさない）、その中で、
 * 各三角形の底辺を chooseBase の "accurate" で選んだときの丸めによる倍面積の差（cm²）の合計が最小のもの。
 * 差がほぼ同じ（0.5cm² 以内）なら最小の角が大きい方。
 */
export function triangulateAccurate(pts) {
  return triangulateBest(pts, (x, y) => x.c < y.c || (x.c === y.c && (x.e < y.e - 0.5 || (Math.abs(x.e - y.e) <= 0.5 && x.m > y.m + 1e-12))), true);
}

/** 区間ごとの動的計画法で、better がいちばん良いとする分け方を探す。e は三角形ごとの丸めの差（withErr のときだけ計算） */
function triangulateBest(pts, better, withErr = false) {
  const n = pts.length; if (n < 3) return null;
  if (n > 120) return triangulate(pts);
  const sgn = Math.sign(signedArea(pts)) || 1;
  const P = pts.map((p) => ({ x: p.x * sgn, y: p.y }));
  const scale = Math.max(...pts.map((p) => Math.abs(p.x)), ...pts.map((p) => Math.abs(p.y)), 1);
  const eps = 1e-12 * scale * scale;
  const valid = chordTable(P, eps);
  const degenerate = (a, b, c) => { const L = Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - b.x, c.y - b.y), Math.hypot(a.x - c.x, a.y - c.y)); return Math.abs(triCross(a, b, c)) <= COLLINEAR_TOL * L * L; };
  // best[i][j]: 頂点 i..j と弦 j-i で囲む部分の最良の分け方 { c: 三角形の数, m: 最小の角, e: 丸めの差の合計, k: 分ける頂点 }
  const best = [...Array(n)].map(() => Array(n).fill(null));
  for (let i = 0; i + 1 < n; i++) best[i][i + 1] = { c: 0, m: Infinity, e: 0, k: -1 };
  for (let len = 2; len < n; len++) for (let i = 0; i + len < n; i++) {
    const j = i + len; if (!valid[i][j]) continue;
    let b = null;
    for (let k = i + 1; k < j; k++) {
      const L = best[i][k], R = best[k][j]; if (!L || !R) continue;
      const a = P[i], m = P[k], c = P[j];
      const deg = degenerate(a, m, c); // 一直線（許容つき）なら向きは問わない
      if (!deg && triCross(a, m, c) < -eps) continue; // 向きが逆（外側の三角形）
      const cand = { c: L.c + R.c + (deg ? 0 : 1), m: Math.min(L.m, R.m, deg ? Infinity : minAngle(a, m, c)), e: L.e + R.e + (deg || !withErr ? 0 : chooseBase([pts[i], pts[k], pts[j]], "accurate").err), k };
      if (!b || better(cand, b)) b = cand;
    }
    best[i][j] = b;
  }
  if (!best[0][n - 1]) return triangulate(pts);
  const tris = [];
  const walk = (i, j) => { if (j - i < 2) return; const k = best[i][j].k; if (!degenerate(P[i], P[k], P[j])) tris.push([i, k, j]); walk(i, k); walk(k, j); };
  walk(0, n - 1);
  return tris.length ? tris : triangulate(pts);
}

/** 弦 i-j が多角形の内側（外周の上を含む）を通るか。外周の辺と交差せず、頂点の間の各区間の中点が内側か外周上 */
function chordTable(P, eps) {
  const n = P.length, V = [...Array(n)].map(() => Array(n).fill(false));
  const L2 = (a, b) => (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const onSeg = (p, a, b) => Math.abs(triCross(a, b, p)) <= Math.max(eps * 10, COLLINEAR_TOL * L2(a, b)) && Math.min(a.x, b.x) - 1e-12 <= p.x && p.x <= Math.max(a.x, b.x) + 1e-12 && Math.min(a.y, b.y) - 1e-12 <= p.y && p.y <= Math.max(a.y, b.y) + 1e-12;
  const inside = (p) => { // 外周の上も内側として扱う
    for (let e = 0; e < n; e++) if (onSeg(p, P[e], P[(e + 1) % n])) return true;
    let w = false; for (let e = 0, f = n - 1; e < n; f = e++) { const a = P[e], b = P[f]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) w = !w; }
    return w;
  };
  const proper = (a, b, c, d) => { const d1 = triCross(a, b, c), d2 = triCross(a, b, d), d3 = triCross(c, d, a), d4 = triCross(c, d, b), e1 = Math.max(eps, COLLINEAR_TOL * L2(a, b)), e2 = Math.max(eps, COLLINEAR_TOL * L2(c, d)); return ((d1 > e1 && d2 < -e1) || (d1 < -e1 && d2 > e1)) && ((d3 > e2 && d4 < -e2) || (d3 < -e2 && d4 > e2)); };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) { V[i][j] = V[j][i] = true; continue; }
    const a = P[i], b = P[j], L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2; if (L2 <= 0) continue;
    let ok = true;
    for (let e = 0; e < n && ok; e++) if (proper(a, b, P[e], P[(e + 1) % n])) ok = false;
    if (!ok) continue;
    const ts = [0, 1];
    for (let v = 0; v < n; v++) if (v !== i && v !== j && onSeg(P[v], a, b)) ts.push(((P[v].x - a.x) * (b.x - a.x) + (P[v].y - a.y) * (b.y - a.y)) / L2);
    ts.sort((x, y) => x - y);
    for (let q = 0; q + 1 < ts.length && ok; q++) { const t = (ts[q] + ts[q + 1]) / 2; if (ts[q + 1] - ts[q] < 1e-12) continue; if (!inside({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })) ok = false; }
    V[i][j] = V[j][i] = ok;
  }
  return V;
}

const diagKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/**
 * 図に描く三斜の線（三角形の辺のうち、外周の上にないもの。重複は1本）。
 * diagonals と違い、途中に頂点が乗る線（例: 対角線の上に内側の角がある）も描ける。入れ替えには diagonals を使う
 */
export function innerEdges(pts, tris) {
  const n = pts.length, seen = new Set(), out = [];
  const scale = Math.max(...pts.map((p) => Math.abs(p.x)), ...pts.map((p) => Math.abs(p.y)), 1), tol = 1e-9 * scale;
  const onBoundary = (p) => { for (let e = 0; e < n; e++) { const a = pts[e], b = pts[(e + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y); if (!L) continue;
    const d = Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / L, t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (L * L);
    if (d <= Math.max(tol * 10, COLLINEAR_TOL * L) && t >= -1e-9 && t <= 1 + 1e-9) return true; } return false; };
  for (const t of tris) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], K = diagKey(a, b); if (seen.has(K)) continue; seen.add(K);
    // 中点がちょうど頂点に重なることがあるため、3か所で調べ、1か所でも外周の上になければ描く
    if ([0.31, 0.5, 0.73].some((f) => !onBoundary({ x: pts[a].x + f * (pts[b].x - pts[a].x), y: pts[a].y + f * (pts[b].y - pts[a].y) }))) out.push({ a: Math.min(a, b), b: Math.max(a, b) }); }
  return out;
}

/** 2つの三角形が共有している対角線（外周の辺は除く） */
export function diagonals(tris, n) {
  const seen = new Map(), out = [];
  tris.forEach((t, ti) => { for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3];
    if ((a + 1) % n === b || (b + 1) % n === a) continue;
    const K = diagKey(a, b); if (seen.has(K)) out.push({ a: Math.min(a, b), b: Math.max(a, b), t1: seen.get(K), t2: ti }); else seen.set(K, ti); } });
  return out;
}

/** 対角線 a-b を入れ替える。凸でない四角形なら { code: "FLIP_NOT_CONVEX" } */
export function flip(pts, tris, a, b) {
  const d = diagonals(tris, pts.length).find((x) => x.a === Math.min(a, b) && x.b === Math.max(a, b));
  if (!d) return { code: "FLIP_NOT_DIAGONAL" };
  const other = (t) => t.find((v) => v !== a && v !== b);
  const c = other(tris[d.t1]), e = other(tris[d.t2]);
  // 四角形 a-c-b-e が凸か（c と e が a-b の反対側、a と b が c-e の反対側）
  const s1 = triCross(pts[a], pts[b], pts[c]) * triCross(pts[a], pts[b], pts[e]);
  const s2 = triCross(pts[c], pts[e], pts[a]) * triCross(pts[c], pts[e], pts[b]);
  if (!(s1 < 0 && s2 < 0)) return { code: "FLIP_NOT_CONVEX" };
  const sgn = Math.sign(signedArea(pts)) || 1;
  const orient = (t) => (Math.sign(signedArea(t.map((i) => pts[i]))) === sgn ? t : [t[0], t[2], t[1]]);
  const out = tris.map((t) => [...t]);
  out[d.t1] = orient([c, e, a]); out[d.t2] = orient([e, c, b]);
  return { tris: out };
}

/** 分け方が今の頂点に対して有効か（頂点数・向き・面積の合計） */
export function trisValid(pts, tris) {
  const n = pts.length;
  if (!Array.isArray(tris) || tris.length < 1 || tris.length > n - 2) return false; // 一直線の点を辺の途中に置く分け方では n-2 より少ない
  if (tris.some((t) => t.length !== 3 || t.some((i) => !(i >= 0 && i < n)))) return false;
  const sgn = Math.sign(signedArea(pts));
  if (tris.some((t) => new Set(t).size !== 3)) return false;
  let sum = 0;
  for (const t of tris) { const sa = signedArea(t.map((i) => pts[i])); if (Math.sign(sa) !== sgn && Math.abs(sa) > 1e-9) return false; sum += Math.abs(sa); }
  const A = area(pts);
  const Lmax = Math.max(...pts.map((p, i) => Math.hypot(pts[(i + 1) % n].x - p.x, pts[(i + 1) % n].y - p.y)));
  return Math.abs(sum - A) <= Math.max(1e-9 * Math.max(1, A), COLLINEAR_TOL * Lmax * Lmax * n); // 一直線とみなした細い三角形を除いた分
}
