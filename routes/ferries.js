'use strict';

const express = require('express');
const { pool } = require('../db');

const router = express.Router();

function parseFerry(body) {
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const carSpots = Number(body.carSpots);
  const cargoCells = Number(body.cargoCells);
  return { id, name, carSpots, cargoCells };
}

function validateFerry(f) {
  if (!f.id) return 'Укажите ID парома';
  if (!f.name) return 'Укажите наименование парома';
  if (!Number.isInteger(f.carSpots) || f.carSpots < 0) return 'Количество машиномест должно быть целым числом ≥ 0';
  if (!Number.isInteger(f.cargoCells) || f.cargoCells < 0) return 'Количество ячеек для грузов должно быть целым числом ≥ 0';
  return null;
}

// GET /api/ferries — список паромов.
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT id, name, car_spots, cargo_cells FROM ferry ORDER BY id');
    res.json(rows);
  } catch (e) {
    next(e);
  }
});

// POST /api/ferries — добавить паром.
router.post('/', async (req, res, next) => {
  try {
    const f = parseFerry(req.body);
    const err = validateFerry(f);
    if (err) return res.status(400).json({ error: err });
    await pool.query('INSERT INTO ferry (id, name, car_spots, cargo_cells) VALUES (?, ?, ?, ?)', [
      f.id, f.name, f.carSpots, f.cargoCells,
    ]);
    const [rows] = await pool.query('SELECT id, name, car_spots, cargo_cells FROM ferry WHERE id = ?', [f.id]);
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Паром с таким ID уже существует' });
    next(e);
  }
});

// PUT /api/ferries/:id — изменить параметры парома.
router.put('/:id', async (req, res, next) => {
  try {
    const f = parseFerry(req.body);
    const err = validateFerry({ ...f, id: req.params.id });
    if (err) return res.status(400).json({ error: err });
    const [result] = await pool.query(
      'UPDATE ferry SET name = ?, car_spots = ?, cargo_cells = ? WHERE id = ?',
      [f.name, f.carSpots, f.cargoCells, req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Паром не найден' });
    const [rows] = await pool.query('SELECT id, name, car_spots, cargo_cells FROM ferry WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (e) {
    next(e);
  }
});

// DELETE /api/ferries/:id — удалить паром.
router.delete('/:id', async (req, res, next) => {
  try {
    const [result] = await pool.query('DELETE FROM ferry WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Паром не найден' });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ error: 'Нельзя удалить паром: он назначен на рейсы' });
    }
    next(e);
  }
});

module.exports = router;
