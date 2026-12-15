import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export async function acquireSessionLock(dataDir) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const file = join(dataDir, '.session.lock');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(file, 'wx', 0o600);
      const token = randomUUID();
      await handle.writeFile(`${process.pid} ${token}\n`);
      const identity = await handle.stat(); await handle.close();
      return async () => {
        let current;
        try { current = await open(file, 'r'); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
        try {
          const [contents, currentIdentity] = await Promise.all([current.readFile('utf8'), current.stat()]);
          if (contents !== `${process.pid} ${token}\n` || identity.dev !== currentIdentity.dev || identity.ino !== currentIdentity.ino) throw new Error('session_lock_ownership_lost');
          await unlink(file);
        } finally { await current.close(); }
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const pid = Number((await readFile(file, 'utf8').catch(() => '')).trim().split(/\s+/u, 1)[0]);
      if (Number.isInteger(pid) && pid > 0) {
        try { process.kill(pid, 0); } catch (probe) {
          if (probe.code === 'ESRCH') { await unlink(file).catch(() => {}); continue; }
        }
      }
      throw new Error('Another LocalAgentOS chat session is using this data directory, or its session lock needs operator review.');
    }
  }
  throw new Error('session_lock_unavailable');
}
