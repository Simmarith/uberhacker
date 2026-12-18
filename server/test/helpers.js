const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');

async function startServer(t) {
  const server = spawn(process.execPath, [require.resolve('../src/server')], {
    env: { ...process.env, PORT: '0', SAVE_SECRET: randomBytes(32).toString('hex') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, 'data');
  const port = String(line).trim().split(':').pop();
  return 'http://localhost:' + port;
}

module.exports = { startServer };
