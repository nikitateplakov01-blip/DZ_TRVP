'use strict';

// Бизнес-логика вместимости парома и переноса «пассажиров» между рейсами.

// Сколько мест/ячеек занимает один «пассажир».
const CAR_SPOTS = { passenger: 1, truck: 2, tractor: 3 };

const TYPES = ['cargo', 'car'];
const CAR_TYPES = ['passenger', 'truck', 'tractor'];

// Занятость одним «пассажиром»: { cargo, cars }.
function passengerUsage(type, carType) {
  if (type === 'cargo') return { cargo: 1, cars: 0 };
  return { cargo: 0, cars: CAR_SPOTS[carType] || 0 };
}

// Текущая загрузка рейса: { cargo, cars } — занятые ячейки грузов и машиномест.
async function getUsage(conn, voyageId, excludePassengerId = null) {
  let sql = 'SELECT type, car_type FROM passenger WHERE voyage_id = ?';
  const params = [voyageId];
  if (excludePassengerId) {
    sql += ' AND id <> ?';
    params.push(excludePassengerId);
  }
  const [rows] = await conn.query(sql, params);
  let cargo = 0;
  let cars = 0;
  for (const r of rows) {
    const u = passengerUsage(r.type, r.car_type);
    cargo += u.cargo;
    cars += u.cars;
  }
  return { cargo, cars };
}

// Рейс с названием пункта назначения и параметрами парома.
async function getVoyage(conn, voyageId) {
  const [rows] = await conn.query(
    `SELECT v.id, v.destination_id, v.ferry_id,
            d.name AS destination_name,
            f.name AS ferry_name, f.car_spots, f.cargo_cells
       FROM voyage v
       JOIN destination d ON d.id = v.destination_id
       JOIN ferry f       ON f.id = v.ferry_id
      WHERE v.id = ?`,
    [voyageId]
  );
  return rows[0] || null;
}

// Возвращает текст ошибки, если паром переполнен, иначе null.
function checkCapacity(ferry, usage) {
  if (usage.cargo > ferry.cargo_cells) {
    return `Паром «${ferry.ferry_name}» переполнен: грузовые ячейки ${usage.cargo} из ${ferry.cargo_cells}`;
  }
  if (usage.cars > ferry.car_spots) {
    return `Паром «${ferry.ferry_name}» переполнен: машиномест ${usage.cars} из ${ferry.car_spots}`;
  }
  return null;
}

module.exports = { CAR_SPOTS, TYPES, CAR_TYPES, passengerUsage, getUsage, getVoyage, checkCapacity };
