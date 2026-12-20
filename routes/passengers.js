'use strict';

const express = require('express');
const { pool } = require('../db');
const { TYPES, CAR_TYPES, passengerUsage, getUsage, getVoyage, checkCapacity } = require('../lib/usage');

const router = express.Router();

// Преобразование строки из БД в объект «пассажира».
function toPassenger(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    carType: row.car_type,
    voyageId: row.voyage_id,
  };
}

// Валидация параметров «пассажира»; возвращает текст ошибки или null.
function validatePassenger(name, type, carType) {
  if (!name) return 'Укажите наименование груза/автомобиля';
  if (!TYPES.includes(type)) return 'Тип должен быть «груз» или «автомобиль»';
  if (type === 'car' && !CAR_TYPES.includes(carType)) return 'Выберите тип автомобиля';
  if (type === 'cargo' && carType != null) return 'Для груза тип автомобиля не указывается';
  return null;
}

// GET /api/voyages/:voyageId/passengers — «пассажиры» рейса.
router.get('/voyages/:voyageId/passengers', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, type, car_type, voyage_id FROM passenger WHERE voyage_id = ? ORDER BY type, id',
      [req.params.voyageId]
    );
    res.json(rows.map(toPassenger));
  } catch (e) {
    next(e);
  }
});

// POST /api/voyages/:voyageId/passengers — добавить груз/автомобиль на рейс.
router.post('/voyages/:voyageId/passengers', async (req, res, next) => {
  try {
    const voyageId = req.params.voyageId;
    const id = typeof req.body.id === 'string' ? req.body.id.trim() : '';
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const type = req.body.type;
    const carType = type === 'car' ? req.body.carType : null;

    if (!id) return res.status(400).json({ error: 'Укажите ID груза/автомобиля' });
    const verr = validatePassenger(name, type, carType);
    if (verr) return res.status(400).json({ error: verr });

    const ferry = await getVoyage(pool, voyageId);
    if (!ferry) return res.status(404).json({ error: 'Рейс не найден' });

    // Проверка вместимости парома.
    const usage = await getUsage(pool, voyageId);
    const added = passengerUsage(type, carType);
    const capacityErr = checkCapacity(ferry, { cargo: usage.cargo + added.cargo, cars: usage.cars + added.cars });
    if (capacityErr) return res.status(400).json({ error: capacityErr });

    await pool.query('INSERT INTO passenger (id, name, type, car_type, voyage_id) VALUES (?, ?, ?, ?, ?)', [
      id, name, type, carType, voyageId,
    ]);
    const [rows] = await pool.query('SELECT id, name, type, car_type, voyage_id FROM passenger WHERE id = ?', [id]);
    res.status(201).json(toPassenger(rows[0]));
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Груз/автомобиль с таким ID уже существует' });
    next(e);
  }
});

// PUT /api/passengers/:id — изменить параметры груза/автомобиля.
router.put('/passengers/:id', async (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const type = req.body.type;
    const carType = type === 'car' ? req.body.carType : null;

    const verr = validatePassenger(name, type, carType);
    if (verr) return res.status(400).json({ error: verr });

    const [[existing]] = await pool.query('SELECT id, voyage_id FROM passenger WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Груз/автомобиль не найден' });

    // Проверка вместимости: загрузка рейса без этого «пассажира» + новые параметры.
    const ferry = await getVoyage(pool, existing.voyage_id);
    const usage = await getUsage(pool, existing.voyage_id, req.params.id);
    const added = passengerUsage(type, carType);
    const capacityErr = checkCapacity(ferry, { cargo: usage.cargo + added.cargo, cars: usage.cars + added.cars });
    if (capacityErr) return res.status(400).json({ error: capacityErr });

    await pool.query('UPDATE passenger SET name = ?, type = ?, car_type = ? WHERE id = ?', [
      name, type, carType, req.params.id,
    ]);
    const [rows] = await pool.query('SELECT id, name, type, car_type, voyage_id FROM passenger WHERE id = ?', [req.params.id]);
    res.json(toPassenger(rows[0]));
  } catch (e) {
    next(e);
  }
});

// DELETE /api/passengers/:id — удалить груз/автомобиль из списка.
router.delete('/passengers/:id', async (req, res, next) => {
  try {
    const [result] = await pool.query('DELETE FROM passenger WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Груз/автомобиль не найден' });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

// POST /api/passengers/:id/transfer — перенести груз/автомобиль на другой рейс.
router.post('/passengers/:id/transfer', async (req, res, next) => {
  try {
    const targetVoyageId = typeof req.body.voyageId === 'string' ? req.body.voyageId.trim() : '';

    const [[passenger]] = await pool.query(
      'SELECT p.id, p.type, p.car_type, p.voyage_id, v.destination_id FROM passenger p LEFT JOIN voyage v ON v.id = p.voyage_id WHERE p.id = ?',
      [req.params.id]
    );
    if (!passenger) return res.status(404).json({ error: 'Груз/автомобиль не найден' });
    if (!passenger.voyage_id) return res.status(400).json({ error: 'Груз/автомобиль не закреплён ни за одним рейсом' });

    const source = await getVoyage(pool, passenger.voyage_id);
    const target = await getVoyage(pool, targetVoyageId);
    if (!target) return res.status(404).json({ error: 'Целевой рейс не найден' });

    // Перенос возможен только при совпадении пункта назначения.
    if (source.destination_id !== target.destination_id) {
      return res.status(400).json({
        error: `Нельзя перенести: пункт назначения рейса «${target.id}» (${target.destination_name}) не совпадает с исходным (${source.destination_name})`,
      });
    }

    // Проверка вместимости целевого парома.
    const usage = await getUsage(pool, targetVoyageId);
    const added = passengerUsage(passenger.type, passenger.car_type);
    const capacityErr = checkCapacity(target, { cargo: usage.cargo + added.cargo, cars: usage.cars + added.cars });
    if (capacityErr) return res.status(400).json({ error: capacityErr });

    await pool.query('UPDATE passenger SET voyage_id = ? WHERE id = ?', [targetVoyageId, req.params.id]);
    const [rows] = await pool.query('SELECT id, name, type, car_type, voyage_id FROM passenger WHERE id = ?', [req.params.id]);
    res.json(toPassenger(rows[0]));
  } catch (e) {
    next(e);
  }
});

module.exports = router;
