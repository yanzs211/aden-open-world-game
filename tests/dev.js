// npm start: serves the game at http://localhost:8080
require('./serve.js').start(+process.argv[2] || 8080).then(() => console.log('http://localhost:' + (process.argv[2] || 8080)));
