const { fork } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const loanRoot = path.resolve(__dirname, '..', 'LoanCorp-API');
// Installed releases share user data even when the active code directory changes.
const userRoot = process.env.RITO_USER_DIR || __dirname;
const data = path.join(userRoot, '.portable');
const children = new Set();
let stopping = false;

function messengerSettings() {
  const file = path.join(userRoot, '.env');
  const env = fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {};
  // Only copy Messenger credentials. Portable generates its own DB and API settings.
  const settings = {
    FB_PAGE_ACCESS_TOKEN: env.FB_PAGE_ACCESS_TOKEN || '',
    FB_VERIFY_TOKEN: env.FB_VERIFY_TOKEN || '',
    FB_APP_SECRET: env.FB_APP_SECRET || env.META_APP_SECRET || ''
  };
  const missing = Object.keys(settings).filter(key => !settings[key].trim());
  if (missing.length) {
    console.warn('Messenger OFF. Missing in', file, missing.join(', '));
    return { FB_PAGE_ACCESS_TOKEN: '', FB_VERIFY_TOKEN: '', FB_APP_SECRET: '' };
  }
  return { ...settings, FB_PAGE_ID: env.FB_PAGE_ID || '' };
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.connected) child.disconnect();
  }
}

function start(root, name, port, settings) {
  return new Promise((resolve, reject) => {
    const child = fork(path.join(root, 'server.js'), [], {
      cwd: root,
      env: {
        ...process.env, ...settings,
        PORT: String(port),
        PORTABLE_DATA_DIR: path.join(data, name),
        NODE_ENV: 'development'
      }
    });
    children.add(child);
    child.once('error', reject);
    child.once('exit', () => {
      children.delete(child);
      if (!stopping) {
        console.error(name + ' stopped unexpectedly.');
        stop(1);
      }
    });
    child.once('message', message => {
      if (message === 'ready' && !stopping) resolve();
    });
  });
}

async function main() {
  for (const root of [loanRoot, __dirname]) {
    if (!fs.existsSync(path.join(root, 'database', 'portable.js'))) {
      throw new Error('Update both projects and place LoanCorp-API next to Chatbot-AI.');
    }
  }
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  function localKey(filename) {
    const file = path.join(data, filename);
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
    }
    const key = fs.readFileSync(file, 'utf8').trim();
    if (key.length < 16) throw new Error('Invalid key in ' + file);
    return key;
  }
  const messenger = messengerSettings();
  const token = randomBytes(32).toString('hex');
  await start(loanRoot, 'loancorp', 4000, { API_TOKEN: token });
  await start(__dirname, 'chatbot', 3000, {
    ADMIN_KEY: localKey('admin-key.txt'),
    TOKEN_ENCRYPTION_KEY: localKey('encryption-key.txt'),
    SESSION_SECRET: randomBytes(32).toString('hex'),
    LOANCORP_API_URL: 'http://127.0.0.1:4000',
    LOANCORP_API_TOKEN: token,
    USE_REAL_API: 'true',
    ...messenger,
    FB_SETUP_PROFILE: 'false'
  });
  console.log('Portable demo ready. Admin key file:', path.join(data, 'admin-key.txt'));
  console.log('http://127.0.0.1:3000/widget.html');
  if (messenger.FB_PAGE_ACCESS_TOKEN) {
    console.log('Messenger configured. Run Start-Ngrok.cmd and check https://<ngrok-domain>/webhook/facebook');
  }
  console.log('Press Ctrl+C to stop both servers.');
  process.send?.('ready');
}

process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));
process.once('disconnect', () => stop(0));
main().catch(error => {
  console.error(error.message);
  stop(1);
});
