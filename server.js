'use strict';

const path = require('path');
const express = require('express');

require('./db'); // загружает `.env` и конфигурацию БД до чтения PORT

const destinationsRouter = require('./routes/destinations');
const ferriesRouter = require('./routes/ferries');
const voyagesRouter = require('./routes/voyages');
const passengersRouter = require('./routes/passengers');
const authRouter = require('./routes/auth');
const profileRouter = require('./routes/profile');
const { requireAuth } = require('./lib/auth');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '5mb' }));

// Статические файлы (HTML/CSS/JS клиента и загруженные аватары).
app.use(express.static(path.join(__dirname, 'public')));

// REST-like API.
app.use('/api/auth', authRouter); // публичный маршрут входа/выхода/проверки
app.use('/api', requireAuth);     // всё остальное под /api — только после авторизации
app.use('/api/destinations', destinationsRouter);
app.use('/api/ferries', ferriesRouter);
app.use('/api/voyages', voyagesRouter);
app.use('/api/profile', profileRouter);
app.use('/api', passengersRouter);

// 404 для неизвестных API-маршрутов.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Не найдено' });
});

// Центральный обработчик ошибок.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

app.listen(PORT, () => {
  console.log(`Сервер запущен: http://127.0.0.1:${PORT}`);
});
