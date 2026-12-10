// 座標法の求積表（両アプリ共通の部品。アプリ固有の処理なし。C-04b）
// 倍面積 = Σ X(i) × { Y(i+1) − Y(i−1) }。座標は mm に丸めた整数で計算し、表に載せた数字だけで検算できるようにする
// pts は {X, Y}（m。X は縦＝北・上、Y は横＝東・右。測量の慣習どおり）

const fmtSigned = (v, digits, div) => { const s = v < 0 ? "-" : "", a = Math.abs(v), i = Math.floor(a / div), f = String(a % div).padStart(digits, "0"); return `${s}${i}.${f}`; };
export const mmText = (v) => fmtSigned(v, 3, 1000);          // mm の整数 → m（小数3桁）
export const mm2Text = (v) => fmtSigned(v, 6, 1000000);      // mm² の整数 → ㎡（小数6桁）

/**
 * @param {{X:number,Y:number}[]} pts 外周の順の座標（m）
 * @param {string[]} names 点の名前
 * @returns {{rows:{name,X,Y,dY,prod}[], double:number, sign:1|-1, dYLabel:string}} 値は mm・mm² の整数。double は倍面積（正）
 */
export function coordAreaTable(pts, names = []) {
  const n = pts.length, P = pts.map((p) => ({ X: Math.round(p.X * 1000), Y: Math.round(p.Y * 1000) }));
  let sum = 0;
  const raw = P.map((p, i) => { const dY = P[(i + 1) % n].Y - P[(i - 1 + n) % n].Y; sum += p.X * dY; return { name: names[i] ?? String(i + 1), X: p.X, Y: p.Y, dY, prod: p.X * dY }; });
  // 外周の向きで合計が負になるときは、差を逆向き（Y(i−1)−Y(i+1)）にして正の倍面積で示す
  const sign = sum < 0 ? -1 : 1;
  const rows = raw.map((r) => ({ ...r, dY: r.dY * sign, prod: r.prod * sign }));
  return { rows, double: Math.abs(sum), sign, dYLabel: sign > 0 ? "Y(i+1)−Y(i−1)" : "Y(i−1)−Y(i+1)" };
}
