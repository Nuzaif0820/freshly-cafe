const fs = require('node:fs');
const path = require('node:path');

function toPlainRow(columns, row) {
  if (!row) return undefined;
  const obj = {};
  for (let i = 0; i < columns.length; i += 1) {
    const col = columns[i];
    const val = row[col] !== undefined ? row[col] : row[i];
    obj[col] = typeof val === 'bigint' ? Number(val) : val;
  }
  return obj;
}

function createLocalDbClient(dbPath) {
  const { DatabaseSync } = require('node:sqlite');
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec('PRAGMA journal_mode = WAL;');

  const client = {
    kind: 'sqlite',
    raw,
    async get(sql, ...args) {
      return raw.prepare(sql).get(...args);
    },
    async all(sql, ...args) {
      return raw.prepare(sql).all(...args);
    },
    async run(sql, ...args) {
      const info = raw.prepare(sql).run(...args);
      return {
        lastInsertRowid: Number(info.lastInsertRowid || 0),
        changes: Number(info.changes || 0)
      };
    },
    async exec(sql) {
      raw.exec(sql);
    },
    async transaction(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(client);
        raw.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          // Ignore rollback error if already rolled back
        }
        throw err;
      }
    },
    async close() {
      raw.close();
    }
  };

  return client;
}

function createTursoDbClient(url, authToken) {
  const { createClient } = require('@libsql/client');
  const remote = createClient({
    url,
    authToken: authToken || undefined
  });

  function wrapExecutor(execObj) {
    return {
      async get(sql, ...args) {
        const rs = await execObj.execute({ sql, args });
        if (!rs.rows || rs.rows.length === 0) return undefined;
        return toPlainRow(rs.columns, rs.rows[0]);
      },
      async all(sql, ...args) {
        const rs = await execObj.execute({ sql, args });
        return (rs.rows || []).map((r) => toPlainRow(rs.columns, r));
      },
      async run(sql, ...args) {
        const rs = await execObj.execute({ sql, args });
        return {
          lastInsertRowid: Number(rs.lastInsertRowid || 0),
          changes: Number(rs.rowsAffected || 0)
        };
      }
    };
  }

  const base = wrapExecutor(remote);
  return {
    kind: 'turso',
    remote,
    ...base,
    async exec(sql) {
      await remote.executeMultiple(sql);
    },
    async transaction(fn) {
      const tx = await remote.transaction('write');
      const txWrapper = wrapExecutor(tx);
      try {
        const result = await fn(txWrapper);
        await tx.commit();
        return result;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          // Ignore rollback failure
        }
        throw err;
      }
    },
    async close() {
      remote.close();
    }
  };
}

function createDbClient(dbPath) {
  const tursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
  const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();
  if (tursoUrl && dbPath !== ':memory:') {
    return createTursoDbClient(tursoUrl, tursoToken);
  }
  return createLocalDbClient(dbPath || path.join(__dirname, '..', 'data', 'freshly_cafe.db'));
}

module.exports = { createDbClient };
