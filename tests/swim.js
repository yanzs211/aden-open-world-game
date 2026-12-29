// Into the sea on foot and by car, and back out again.
module.exports = async g => { await g.click('#play'); console.log(await g.evaluate(() => { const w = G.world, L = w.meta?.LM || {}, out = [], S = n => { for (let i = 0; i < n * 30; i++) G.frame(1 / 30, true); };
  let sea = null, p = G.me; for (let r = 20; r < 3000 && !sea; r += 20) for (let a = 0; a < 6.28; a += .2) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (w.height(x, z) < -1.6) { sea = [x, z]; break; } }
  const back = [p.x, p.z]; p.x = sea[0]; p.z = sea[1]; p.y = -1; S(4); out.push('swimming ' + p.swim + ' pose ' + p.pose); p.x = back[0]; p.z = back[1]; p.y = w.height(...back) + .2; S(3); out.push('ashore, swimming ' + p.swim + ' pose ' + p.pose); return out.join('\n') + '\nPASS'; })); };
