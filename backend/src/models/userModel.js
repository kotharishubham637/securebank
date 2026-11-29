'use strict';

const { pool } = require('../config/db');

const PUBLIC_COLUMNS = 'id, full_name, email, phone, created_at';

async function create(conn, { fullName, email, passwordHash, phone }) {
  const [res] = await conn.execute(
    'INSERT INTO users (full_name, email, password_hash, phone) VALUES (?, ?, ?, ?)',
    [fullName, email, passwordHash, phone || null]
  );
  return res.insertId;
}

async function findByEmail(email, conn = pool) {
  const [rows] = await conn.execute(
    'SELECT id, full_name, email, password_hash, phone, created_at FROM users WHERE email = ?',
    [email]
  );
  return rows[0] || null;
}

async function findById(id, conn = pool) {
  const [rows] = await conn.execute(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function updateProfile(id, { fullName, phone }) {
  await pool.execute('UPDATE users SET full_name = ?, phone = ? WHERE id = ?', [
    fullName,
    phone || null,
    id,
  ]);
  return findById(id);
}

/** Maps a DB row to the shape returned to clients. password_hash is never included. */
function serialize(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    createdAt: row.created_at,
  };
}

module.exports = { create, findByEmail, findById, updateProfile, serialize };
