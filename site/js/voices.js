// What people say, out loud in Adeni Arabic and written over their heads: [Arabic, English, seconds].
import { ar } from './lang.js';
export const VO = {
  bus0: ['كريتر! كريتر! كريتر!', 'Crater! Crater! Crater!', 2.68], bus1: ['الشيخ عثمان! الشيخ!', 'Sheikh Othman! Sheikh!', 3.24], bus2: ['المعلا، التواهي!', 'Ma’alla, Tawahi!', 3.78], bus3: ['خور مكسر! واحد باقي!', 'Khormaksar! One seat left!', 2.5], bus4: ['اطلع اطلع! هيا نمشي!', 'Get on, get on! Let’s go!', 2.2],
  sell0: ['طازج يا موز!', 'Fresh bananas!', 2.6], sell1: ['مانجو! مانجو حالي!', 'Mango! Sweet mango!', 2.17], sell2: ['تعال شوف!', 'Come, look!', 2.06],
  hail0: ['وقف يا أسطى!', 'Stop, driver!', 1.04], hail1: ['على جنب!', 'Pull over!', 1.83], hail2: ['كريتر يا أسطى؟', 'Crater, driver?', 2.01],
  ride0: ['هيا هيا!', 'Go, go!', 1.27], ride1: ['انتبه يا عم! شوي شوي!', 'Watch out, uncle! Slowly!', 2.15],
  drive0: ['يا أخي امشي!', 'Brother, move!', 1.16], drive1: ['حرك يا أخي!', 'Move it, brother!', 1.63], drive2: ['الطريق يا ناس!', 'Clear the road!', 1.37],
  tea0: ['واحد شاهي ملبن!', 'One milk tea!', 1.61], tea1: ['والله صدق!', 'I swear it’s true!', 1.86], tea2: ['لا لا! ما صدقت!', 'No, no! I don’t believe it!', 2.62],
  scare0: ['يا مجنون! انتبه!', 'Madman! Watch it!', 1.79], scare1: ['أيش هذا؟ فتّح عيونك!', 'What is this? Open your eyes!', 2.1], scareW0: ['انتبه يا ولدي!', 'Careful, my son!', 2.1], scareW1: ['بشويش! الأولاد في الشارع!', 'Slow down! Children in the street!', 2.44],
  woman0: ['هيا يا بنتي، تأخرنا.', 'Come on, daughter, we’re late.', 2.05], woman1: ['بكم هذا؟ غالي والله!', 'How much? That’s too much!', 2.32],
  kid0: ['هات هات!', 'Pass it, pass it!', .99], kid1: ['هنا! هنا! شوت!', 'Here! Here! Shoot!', 1.96], kid2: ['قووول!', 'Goal!', .87], kid3: ['شوت يا بطل!', 'Shoot, champ!', 1.22],
  shop0: ['حيّا الله من جانا! تفضل.', 'Welcome! Come in.', 2.69], shop1: ['أهلاً يا غالي، أيش تحتاج؟', 'Hello, my friend. What do you need?', 2], thanks0: ['بالعافية عليك!', 'Good health to you!', 1.57], thanks1: ['مبروك عليك!', 'Enjoy it!', 1.1],
  greet0: ['السلام عليكم.', 'Peace be with you.', 1.05], greet1: ['وعليكم السلام، كيف الحال؟', 'And with you. How are things?', 2.26], off0: ['على جنب يا أسطى!', 'Pull over, driver!', 1.1], thief0: ['يا سارق! سيارتي!', 'Thief! My car!', 2.07],
  chat0: ['كيفك يا خبير؟', 'How are you, my friend?', 1.08], chat1: ['جرّب الزربيان، بتدعي لي.', 'Try the zurbian. You will thank me.', 2.18], chat2: ['شمسان ما له طريق. يا تمشي يا تجلس.', 'Shamsan has no road. You walk, or you do not go.', 3.74], chat3: ['أهلاً وسهلاً. شاهي؟', 'Welcome. Tea?', 2.18], chat4: ['الكهرباء! اشتغلت ساعتين كاملة اليوم.', 'The power! It was on for two whole hours today.', 3.2], chat5: ['هذه الشوارع تاكل الكفرات. خفف عند الحفر.', 'These streets eat tyres. Slow down for the holes.', 3.93],
  chatW0: ['وعليكم السلام. الخبز في الشارع الثاني أحسن.', 'And peace to you. The bread is better on the next street.', 3.63], chatW1: ['الحر اليوم نار!', 'This heat today!', 2.2], chatW2: ['انتبه، السوّاقين هنا مجانين.', 'Careful, the drivers here are mad.', 2.95], chatK0: ['عمو! ارمي لنا الكرة!', 'Uncle! Throw us the ball!', 1.98],
};
// seconds of each story line, in the order the jobs say them
export const STORY = [11.67, 3.79, 3.77, 8.32, 3.79, 8.86, 4.13, 5.68, 4.23, 6.55, 4.03, 4.19, 4.52, 9.2, 4.1, 6.96, 2.5, 9.21, 6.46];
const G = {}; for (const k in VO) (G[k.replace(/\d+$/, '')] ||= []).push(k); G.row = ['tea1', 'tea2', 'drive0', 'scare0', 'scare1']; G.rowW = ['woman1']; G.talk = ['tea1', 'tea2', 'chat1', 'chat2', 'chat4', 'chat5', 'greet0', 'greet1'];
const last = {}; let now = 0; // never the same clip twice in a row, never a babble
export const said = { n: 0, log: [] };
// someone at q says one of a group of lines; women and children have their own voices. Returns false when it stayed quiet.
export function speak(g, q, k, o = {}) {
  const p = g.pos3(), d = Math.hypot(q.x - p.x, q.z - p.z); if (d > (o.far || 55)) return false;
  const w = q.kind === 'woman' ? 'W' : q.child ? 'K' : ''; if (w === 'W' && !G[k + 'W']) { if (!['tea', 'hail', 'greet', 'talk'].includes(k)) return false; k = 'woman'; } else if (w && G[k + w]) k += w; else if (w === 'K') k = 'kid';
  const L = G[k], t = g.t; if (!L) return false; if (now > t + 1) now = 0; if (!o.force && (t < now || L.every(c => last[c] > t - 7 && last[c] <= t))) return false;
  let c, n = 0; do c = L[Math.random() * L.length | 0]; while (n++ < 8 && L.length > 1 && last[c] > t - 12 && last[c] <= t);
  last[c] = t; now = t + .55; said.n++; if (said.log.push(c) > 200) said.log.shift();
  g.audio.clip(c, q.x, q.z, { v: (o.v || 1) * (g.shops.r && !g.shops.sees(q) ? .35 : 1), rate: o.me || o.force === 2 ? 1 : .94 + (((q.ph || 3) * 7.3) % 1) * .12, far: o.far || 55 });
  if (o.bub !== 0 && (o.force || d < 24 && g.ui.bub.length < 3)) g.ui.say(q, VO[c][ar ? 0 : 1]); return c;
}
