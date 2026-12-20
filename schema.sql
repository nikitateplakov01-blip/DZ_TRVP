-- Схема БД для приложения «Порт» (ТРВП-005).
-- Личный кабинет администратора порта: распределение автомобилей и грузов по рейсам.

CREATE DATABASE IF NOT EXISTS port_ferry
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE port_ferry;

-- Пункты назначения (задаются изначально, дополняются через интерфейс).
CREATE TABLE IF NOT EXISTS destination (
  id   INT          NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_destination_name (name)
) ENGINE = InnoDB;

-- Паромы (задаются изначально).
CREATE TABLE IF NOT EXISTS ferry (
  id          VARCHAR(64)  NOT NULL,
  name        VARCHAR(255) NOT NULL,
  car_spots   INT          NOT NULL DEFAULT 0,  -- количество машиномест
  cargo_cells INT          NOT NULL DEFAULT 0,  -- количество ячеек для грузов
  PRIMARY KEY (id)
) ENGINE = InnoDB;

-- Рейсы.
CREATE TABLE IF NOT EXISTS voyage (
  id             VARCHAR(64) NOT NULL,
  destination_id INT         NOT NULL,
  ferry_id       VARCHAR(64) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_voyage_destination FOREIGN KEY (destination_id) REFERENCES destination (id) ON DELETE RESTRICT,
  CONSTRAINT fk_voyage_ferry       FOREIGN KEY (ferry_id)       REFERENCES ferry (id)       ON DELETE RESTRICT
) ENGINE = InnoDB;

-- Грузы и автомобили («пассажиры» парома).
-- type:     'cargo' — груз, 'car' — автомобиль.
-- car_type: 'passenger' — легковой (1 машиноместо), 'truck' — грузовик (2), 'tractor' — тягач с прицепом (3).
CREATE TABLE IF NOT EXISTS passenger (
  id        VARCHAR(64)  NOT NULL,
  name      VARCHAR(255) NOT NULL,
  type      ENUM('cargo', 'car')                    NOT NULL,
  car_type  ENUM('passenger', 'truck', 'tractor')   NULL,
  voyage_id VARCHAR(64)  NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_passenger_voyage FOREIGN KEY (voyage_id) REFERENCES voyage (id) ON DELETE CASCADE
) ENGINE = InnoDB;

-- Пользователи (администратор) для авторизации.
CREATE TABLE IF NOT EXISTS users (
  id            INT          NOT NULL AUTO_INCREMENT,
  username      VARCHAR(64)  NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name  VARCHAR(255) NULL,
  avatar        VARCHAR(255) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username)
) ENGINE = InnoDB;

-- Начальные данные (seed)

INSERT INTO destination (name) VALUES
  ('Калининград'),
  ('Санкт-Петербург'),
  ('Стокгольм'),
  ('Хельсинки'),
  ('Таллин')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO ferry (id, name, car_spots, cargo_cells) VALUES
  ('F-101', 'Балтика',      30, 20),
  ('F-102', 'Нева',         40, 25),
  ('F-103', 'Приморский',   25, 15),
  ('F-104', 'Морской бриз', 50, 30)
ON DUPLICATE KEY UPDATE name = VALUES(name), car_spots = VALUES(car_spots), cargo_cells = VALUES(cargo_cells);

INSERT INTO voyage (id, destination_id, ferry_id) VALUES
  ('R-001', (SELECT id FROM destination WHERE name = 'Калининград'), 'F-101'),
  ('R-002', (SELECT id FROM destination WHERE name = 'Стокгольм'),   'F-102'),
  ('R-003', (SELECT id FROM destination WHERE name = 'Санкт-Петербург'), 'F-103')
ON DUPLICATE KEY UPDATE destination_id = VALUES(destination_id), ferry_id = VALUES(ferry_id);

INSERT INTO passenger (id, name, type, car_type, voyage_id) VALUES
  ('C-001', 'Контейнеры с электроникой', 'cargo', NULL,           'R-001'),
  ('C-002', 'Стройматериалы',            'cargo', NULL,           'R-001'),
  ('A-001', 'Toyota Camry',              'car',   'passenger',    'R-001'),
  ('A-002', 'Volvo FH16',                'car',   'truck',        'R-002'),
  ('A-003', 'Scania R450 (тягач)',       'car',   'tractor',      'R-002')
ON DUPLICATE KEY UPDATE name = VALUES(name), type = VALUES(type), car_type = VALUES(car_type), voyage_id = VALUES(voyage_id);
