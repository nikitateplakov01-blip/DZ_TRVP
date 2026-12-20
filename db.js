'use strict';

const path = require('path');
const mysql = require('mysql2/promise');

// Load `.env` if it exists (built-in since Node 20.12). Path is absolute so it
// works regardless of the current working directory.
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch (e) {
  // .env is optional — env vars / defaults are used instead.
}

const config = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'admin',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'port_ferry',
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  decimalNumbers: true,
};

// Пул соединений к рабочей базе (port_ferry).
const pool = mysql.createPool(config);

// Соединение к серверу БЕЗ выбора базы — для создания БД и чтения схемы.
// multipleStatements разрешает выполнение всего файла схемы одним вызовом.
function createServerConnection() {
  const { database, ...serverCfg } = config;
  return mysql.createConnection({ ...serverCfg, multipleStatements: true });
}

module.exports = { config, pool, createServerConnection };
