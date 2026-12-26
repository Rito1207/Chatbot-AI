const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const lockfile = require('proper-lockfile');

const directory = process.env.PORTABLE_DATA_DIR;
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
const unlock = lockfile.lockSync(directory);
const database = new PGlite(directory);

async function initialize() {
  await database.waitReady;
  await database.transaction(async tx => {
    const result = await tx.query("SELECT to_regclass('public.conversations') AS existing");
    if (result.rows[0].existing) return;

    // Use only the creation section of the reset script, on an empty database.
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    const start = schema.indexOf('CREATE TABLE conversations (');
    if (start < 0) throw new Error('Missing portable schema');
    await tx.exec(schema.slice(start));
  });
}

const ready = initialize();
module.exports = {
  ready,
  async query(sql, params = []) {
    await ready;
    return database.query(sql, params);
  },
  async end() {
    await database.close();
    unlock();
  }
};
