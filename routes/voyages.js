'use strict';

const express = require('express');
const { pool } = require('../db');
const { getUsage, checkCapacity } = require('../lib/usage');

const router = express.Router();

// GET /api/voyages — список рейсов с загрузкой парома.
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT v.id, v.destination_id, v.ferry_id,
              d.name AS destination_name,
              f.name AS ferry_name, f.car_spots, f.cargo_cells,
              COALESCE((SELECT COUNT(*) FROM passenger p WHERE p.voyage_id = v.id), 0) AS passenger_count,
              COALESCE((SELECT COUNT(*) FROM passenger p WHERE p.voyage_id = v.id AND p.type = 'cargo'), 0) AS cargo_used,
              COALESCE((SELECT SUM(CASE p.car_type WHEN 'passenger' THEN 1 WHEN 'truck' THEN 2 WHEN 'tractor' THEN 3 ELSE 0 END)
                          FROM passenger p WHERE p.voyage_id = v.id AND p.type = 'car'), 0) AS cars_used
         FROM voyage v
         JOIN destination d ON d.id = v.destination_id
         JOIN ferry f       ON f.id = v.ferry_id
        ORDER BY v.id`
    );
    res.json(rows);
  } catch (e) {
    next(e);
  }
});

// POST /api/voyages — добавить рейс.
router.post('/', async (req, res, next) => {
  try {
    const id = typeof req.body.id === 'string' ? req.body.id.trim() : '';
    const destinationId = req.body.destinationId;
    const ferryId = typeof req.body.ferryId === 'string' ? req.body.ferryId.trim() : '';

    if (!id) return res.status(400).json({ error: 'Укажите ID рейса' });
    if (!destinationId) return res.status(400).json({ error: 'Выберите пункт назначения' });
    if (!ferryId) return res.status(400).json({ error: 'Выберите паром' });

    const [[dest]] = await pool.query('SELECT id FROM destination WHERE id = ?', [destinationId]);
    if (!dest) return res.status(400).json({ error: 'Пункт назначения не найден' });
    const [[ferry]] = await pool.query('SELECT id FROM ferry WHERE id = ?', [ferryId]);
    if (!ferry) return res.status(400).json({ error: 'Паром не найден' });

    await pool.query('INSERT INTO voyage (id, destination_id, ferry_id) VALUES (?, ?, ?)', [
      id, destinationId, ferryId,
    ]);

    const [rows] = await pool.query(
      `SELECT v.id, v.destination_id, v.ferry_id,
              d.name AS destination_name, f.name AS ferry_name, f.car_spots, f.cargo_cells,
              0 AS passenger_count, 0 AS cargo_used, 0 AS cars_used
         FROM voyage v
         JOIN destination d ON d.id = v.destination_id
         JOIN ferry f       ON f.id = v.ferry_id
        WHERE v.id = ?`,
      [id]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Рейс с таким ID уже существует' });
    next(e);
  }
});

// PUT /api/voyages/:id — изменить информацию о рейсе (пункт назначения и паром).
router.put('/:id', async (req, res, next) => {
  try {
    const destinationId = req.body.destinationId;
    const ferryId = typeof req.body.ferryId === 'string' ? req.body.ferryId.trim() : '';

    if (!destinationId) return res.status(400).json({ error: 'Выберите пункт назначения' });
    if (!ferryId) return res.status(400).json({ error: 'Выберите паром' });

    const [[existing]] = await pool.query('SELECT id, ferry_id FROM voyage WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Рейс не найден' });

    const [[dest]] = await pool.query('SELECT id FROM destination WHERE id = ?', [destinationId]);
    if (!dest) return res.status(400).json({ error: 'Пункт назначения не найден' });
    const [[ferry]] = await pool.query('SELECT id FROM ferry WHERE id = ?', [ferryId]);
    if (!ferry) return res.status(400).json({ error: 'Паром не найден' });

    // Если меняется паром — проверить, вмещает ли новый паром уже загруженных «пассажиров».
    if (ferryId !== existing.ferry_id) {
      const [[newFerry]] = await pool.query('SELECT name AS ferry_name, car_spots, cargo_cells FROM ferry WHERE id = ?', [ferryId]);
      const usage = await getUsage(pool, req.params.id);
      const err = checkCapacity(newFerry, usage);
      if (err) return res.status(400).json({ error: err });
    }

    await pool.query('UPDATE voyage SET destination_id = ?, ferry_id = ? WHERE id = ?', [
      destinationId, ferryId, req.params.id,
    ]);

    const [rows] = await pool.query(
      `SELECT v.id, v.destination_id, v.ferry_id,
              d.name AS destination_name, f.name AS ferry_name, f.car_spots, f.cargo_cells
         FROM voyage v
         JOIN destination d ON d.id = v.destination_id
         JOIN ferry f       ON f.id = v.ferry_id
        WHERE v.id = ?`,
      [req.params.id]
    );
    res.json(rows[0]);
  } catch (e) {
    next(e);
  }
});

// DELETE /api/voyages/:id — удалить рейс (вместе с его «пассажирами»).
router.delete('/:id', async (req, res, next) => {
  try {
    const [result] = await pool.query('DELETE FROM voyage WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Рейс не найден' });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
