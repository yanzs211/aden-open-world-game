// drives the first job and lists what costs health or brings police. T=seconds of game time
module.exports = async (g) => { g.on('pageerror', e => console.log('PE', e.message)); await require('./playthrough.js')(g, async () => {}); console.log(JSON.stringify(await g.evaluate(() => window.LOG))); };
