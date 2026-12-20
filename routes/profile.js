'use strict';

const fs = require('fs');
const path = require('path');
const express = require('express');
const { pool } = require('../db');
const { hashPassword, verifyPassword } = require('../lib/auth');

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads', 'avatars');
const ALLOWED = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};
const MAX_BYTES = 2 * 1024 * 1024; // 2 МБ

function parseDataUrl(dataUrl) {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl || '');
  if (!m) return null;
  return { mime: m[1], base64: m[2] };
}

function toProfile(user) {
  return {
    username: user.username,
    displayName: user.display_name || '',
    avatar: user.avatar || '',
  };
}

async function getUser(id) {
  const [[user]] = await pool.query(
    'SELECT id, username, display_name, avatar FROM users WHERE id = ?',
    [id]
  );
  return user;
}

// GET /api/profile — данные профиля.
router.get('/', async (req, res, next) => {
  try {
    const user = await getUser(req.user.id);
    res.json(toProfile(user));
  } catch (e) {
    next(e);
  }
});

// PUT /api/profile — обновить отображаемое имя.
router.put('/', async (req, res, next) => {
  try {
    const displayName = typeof req.body.displayName === 'string' ? req.body.displayName.trim() : '';
    await pool.query('UPDATE users SET display_name = ? WHERE id = ?', [displayName, req.user.id]);
    const user = await getUser(req.user.id);
    res.json(toProfile(user));
  } catch (e) {
    next(e);
  }
});

// POST /api/profile/avatar — загрузить аватар (base64 data URL).
router.post('/avatar', async (req, res, next) => {
  try {
    const parsed = parseDataUrl(req.body.dataUrl);
    if (!parsed) return res.status(400).json({ error: 'Некорректное изображение' });
    if (!ALLOWED[parsed.mime]) return res.status(400).json({ error: 'Поддерживаются PNG, JPEG, GIF, WebP' });

    const buf = Buffer.from(parsed.base64, 'base64');
    if (buf.length > MAX_BYTES) {
      return res.status(400).json({ error: 'Изображение слишком большое (максимум 2 МБ)' });
    }

    const user = await getUser(req.user.id);
    const filename = `avatar-${user.id}-${Date.now()}.${ALLOWED[parsed.mime]}`;
    const avatarUrl = `/uploads/avatars/${filename}`;

    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);

    await pool.query('UPDATE users SET avatar = ? WHERE id = ?', [avatarUrl, req.user.id]);

    // Удалить прежний файл, если он лежит в нашей папке загрузок.
    if (user.avatar && user.avatar.startsWith('/uploads/avatars/')) {
      try {
        fs.unlinkSync(path.join(__dirname, '..', 'public', user.avatar));
      } catch (e) {
        /* старый файл мог отсутствовать */
      }
    }

    res.json({ avatar: avatarUrl });
  } catch (e) {
    next(e);
  }
});

// DELETE /api/profile/avatar — удалить аватар.
router.delete('/avatar', async (req, res, next) => {
  try {
    const user = await getUser(req.user.id);
    if (user.avatar && user.avatar.startsWith('/uploads/avatars/')) {
      try {
        fs.unlinkSync(path.join(__dirname, '..', 'public', user.avatar));
      } catch (e) {
        /* ignore */
      }
    }
    await pool.query('UPDATE users SET avatar = NULL WHERE id = ?', [req.user.id]);
    res.json({ avatar: '' });
  } catch (e) {
    next(e);
  }
});

// PUT /api/profile/password — смена пароля.
router.put('/password', async (req, res, next) => {
  try {
    const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Заполните все поля' });
    }
    if (newPassword.length < 4) {
      return res.status(400).json({ error: 'Новый пароль должен быть не короче 4 символов' });
    }

    const [[user]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const ok = await verifyPassword(currentPassword, user.password_hash);
    if (!ok) {
      return res.status(400).json({ error: 'Текущий пароль неверен' });
    }

    const hash = await hashPassword(newPassword);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
