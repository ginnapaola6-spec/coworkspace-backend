CREATE DATABASE IF NOT EXISTS coworkspace CHARACTER SET utf8mb4;
USE coworkspace;

CREATE TABLE usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  correo VARCHAR(120) NOT NULL UNIQUE,
  contrasena_hash VARCHAR(255) NOT NULL,
  rol ENUM('USUARIO','ADMIN') NOT NULL DEFAULT 'USUARIO',
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE salas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  ubicacion VARCHAR(100) NOT NULL,
  capacidad INT NOT NULL CHECK (capacidad > 0),
  descripcion TEXT,
  activa BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE reservas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  sala_id INT NOT NULL,
  fecha DATE NOT NULL,
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL,
  estado ENUM('ACTIVA','CANCELADA') NOT NULL DEFAULT 'ACTIVA',
  motivo VARCHAR(200),
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (hora_fin > hora_inicio),
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  FOREIGN KEY (sala_id) REFERENCES salas(id)
);

INSERT INTO salas (nombre, ubicacion, capacidad, descripcion) VALUES
  ('Sala Innovación Alpha', 'Piso 2 - Ala Norte', 8, 'Pantalla interactiva y Wi-Fi dedicada'),
  ('Cabina Focus Individual', 'Piso 1 - Zona Silencio', 2, 'Cabina acústica para videollamadas');
