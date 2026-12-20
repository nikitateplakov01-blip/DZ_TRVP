'use strict';

const express = require('express');
const { pool } = require('../db');

const router = express.Router();

// GET /api/destinations — список пунктов назначения.
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT id, name FROM destination ORDER BY name');
    res.json(rows);
  } catch (e) {
    next(e);
  }
});

// POST /api/destinations — добавить пункт назначения.
router.post('/', async (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ error: 'Укажите название пункта назначения' });
    }
    const [result] = await pool.query('INSERT INTO destination (name) VALUES (?)', [name]);
    const [rows] = await pool.query('SELECT id, name FROM destination WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Такой пункт назначения уже существует' });
    }
    next(e);
  }
});

// PUT /api/destinations/:id — переименовать пункт назначения.
router.put('/:id', async (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ error: 'Укажите название пункта назначения' });
    }
    const [result] = await pool.query('UPDATE destination SET name = ? WHERE id = ?', [name, req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Пункт назначения не найден' });
    }
    const [rows] = await pool.query('SELECT id, name FROM destination WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Такой пункт назначения уже существует' });
    }
    next(e);
  }
});

// DELETE /api/destinations/:id — удалить пункт назначения.
router.delete('/:id', async (req, res, next) => {
  try {
    const [result] = await pool.query('DELETE FROM destination WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Пункт назначения не найден' });
    }
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ error: 'Нельзя удалить пункт назначения: на него есть рейсы' });
    }
    next(e);
  }
});

module.exports = router;
