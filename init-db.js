'use strict';

const fs = require('fs');
const path = require('path');
const { createServerConnection } = require('./db');
const { hashPassword } = require('./lib/auth');

// Добавляет колонку в таблицу, если её ещё нет (идемпотентная миграция).
async function ensureColumn(conn, table, column, ddl) {
  const [[row]] = await conn.query(
    `SELECT COUNT(*) AS c
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (row.c === 0) {
    await conn.query(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

// Создаёт базу данных и таблицы, загружает начальные данные из schema.sql,
// затем создаёт/обновляет учётную запись администратора.
async function main() {
  const sqlPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  const conn = await createServerConnection();
  try {
    await conn.query(sql);

    // Миграция существующей базы (колонки профиля).
    await ensureColumn(conn, 'users', 'display_name', 'display_name VARCHAR(255) NULL');
    await ensureColumn(conn, 'users', 'avatar', 'avatar VARCHAR(255) NULL');

    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD || 'admin';
    const passwordHash = await hashPassword(password);

    await conn.query(
      'INSERT INTO users (username, password_hash) VALUES (?, ?) ' +
        'ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)',
      [username, passwordHash]
    );

    console.log('✓ База данных и таблицы созданы, начальные данные загружены.');
    console.log(`✓ Администратор «${username}» создан/обновлён.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Ошибка инициализации БД:', err.message);
  process.exit(1);
});
