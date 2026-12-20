'use strict';

// Авторизация: хэширование паролей (bcrypt), JWT-сессии в httpOnly-куки. Печенюшки >_<

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const SESSION_SECRET = process.env.SESSION_SECRET || 'dev-secret-change-me';
const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 дней
const COOKIE_NAME = 'token';

function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function signToken(user) {
  return jwt.sign({ sub: user.id, username: user.username }, SESSION_SECRET, {
    expiresIn: TOKEN_TTL_SECONDS,
  });
}

function verifyToken(token) {
  return jwt.verify(token, SESSION_SECRET);
}

// Простое чтение куки из заголовка (без доп. зависимостей).
function getCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function setAuthCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${TOKEN_TTL_SECONDS}`
  );
}

function clearAuthCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

// Middleware: пропускает только авторизованных пользователей.
function requireAuth(req, res, next) {
  const token = getCookie(req, COOKIE_NAME);
  if (!token) {
    return res.status(401).json({ error: 'Требуется авторизация' });
  }
  try {
    const payload = verifyToken(token);
    req.user = { id: payload.sub, username: payload.username };
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Сессия истекла, войдите заново' });
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  requireAuth,
  setAuthCookie,
  clearAuthCookie,
};
