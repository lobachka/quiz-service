const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();
const config = require("./config");

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

const db = new sqlite3.Database(config.dbPath);

function run(sql, params = [], connection = db) {
  return new Promise((resolve, reject) => {
    connection.run(sql, params, function onRun(err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function all(sql, params = [], connection = db) {
  return new Promise((resolve, reject) => {
    connection.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function transaction(work) {
  const connection = new sqlite3.Database(config.dbPath);
  const execute = (sql, params) => run(sql, params, connection);
  try {
    await execute("BEGIN IMMEDIATE");
    try {
      const result = await work(execute, (sql, params) => all(sql, params, connection));
      await execute("COMMIT");
      return result;
    } catch (error) {
      await execute("ROLLBACK");
      throw error;
    }
  } finally {
    await new Promise((resolve, reject) => connection.close((error) => error ? reject(error) : resolve()));
  }
}

module.exports = { db, run, get, all, transaction };
