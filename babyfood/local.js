'use strict';

const net = require('node:net');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { fork, spawn } = require('node:child_process');

// This pipe belongs to one installation, address and port. No TCP shutdown endpoint is exposed.
function pipeName(host, port) {
  const key = [__dirname.toLowerCase(), host.toLowerCase(), port].join('\n');
  return '\\\\.\\pipe\\babyfood-' + createHash('sha256').update(key).digest('hex').slice(0, 32);
}

async function enableDesktopControl(server, host, port) {
  const browserHost = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host;
  const url = 'http://' + (browserHost.includes(':') ? '[' + browserHost + ']' : browserHost) + ':' + port;
  const control = net.createServer(socket => {
    socket.setTimeout(2000, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.once('data', data => {
      if (data.toString() === 's') {
        socket.setTimeout(0);
        server.close(() => socket.end('stopped'));
        server.closeIdleConnections?.();
      } else {
        socket.end(url);
      }
    });
  });
  server.once('close', () => control.close());
  await new Promise((resolve, reject) => {
    control.once('error', reject);
    control.listen(pipeName(host, port), resolve);
  });
  return url;
}

function requestInstance(host, port, command) {
  return new Promise((resolve, reject) => {
    let reply = '';
    const socket = net.connect(pipeName(host, port), () => socket.write(command));
    socket.setEncoding('utf8');
    socket.on('data', chunk => { reply += chunk; });
    socket.on('end', () => resolve(reply));
    socket.on('error', error => {
      if (error.code === 'ENOENT' || error.code === 'ECONNREFUSED') resolve(null);
      else reject(error);
    });
  });
}

function launch() {
  return new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'server.js'), ['--desktop'], {
      detached: true, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc']
    });
    child.once('error', reject);
    child.once('exit', code => reject(new Error('服务启动失败，退出码 ' + code)));
    child.once('message', message => {
      child.disconnect();
      child.unref();
      if (message.error) reject(new Error(message.error));
      else resolve(message.url);
    });
  });
}

async function main() {
  if (process.platform !== 'win32') throw new Error('请使用 npm start 在终端中运行服务。');
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 必须为 1 至 65535 的整数。');
  const stop = process.argv[2] === 'stop';
  const reply = await requestInstance(host, port, stop ? 's' : '?');
  if (stop) {
    console.log(reply === 'stopped' ? '服务已停止。' : '本目录的桌面服务尚未运行。');
    return;
  }
  const url = reply || await launch();
  console.log('小食逅 ' + url);
  if (!process.argv.includes('--no-open')) {
    const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
      detached: true, windowsHide: true, stdio: 'ignore'
    });
    browser.once('error', () => console.error('请在浏览器中打开 ' + url));
    browser.unref();
  }
}

module.exports = { enableDesktopControl };
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
