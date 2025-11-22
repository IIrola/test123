// src/db.js
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';
import { fileURLToPath } from 'url';

// 1. Definir rutas absolutas
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, 'gobierno_relacional.db');

// Debug: Usamos console.error porque NO rompe el protocolo MCP (console.log sí lo rompe)
console.error(`🔌 DB Path: ${dbPath}`);

// 2. Abrir conexión
const dbPromise = open({
  filename: dbPath,
  driver: sqlite3.Database
});

export async function searchProgramas(keyword) {
  try {
    const db = await dbPromise;
    const sql = `
      SELECT p.id, p.nombre, p.descripcion, i.acronimo as institucion, c.nombre as categoria 
      FROM programas p
      LEFT JOIN instituciones i ON p.fk_institucion = i.id
      LEFT JOIN categorias c ON p.fk_categoria = c.id
      WHERE p.nombre LIKE ? OR p.descripcion LIKE ? OR i.nombre LIKE ?
      LIMIT 10
    `;
    const searchParam = `%${keyword}%`;
    return await db.all(sql, [searchParam, searchParam, searchParam]);
  } catch (error) {
    console.error("❌ Error SQL:", error);
    return [];
  }
}

export async function getProgramaDetalle(id) {
  try {
    const db = await dbPromise;
    const sqlPrograma = `
      SELECT p.*, i.nombre as institucion_nombre, i.direccion, i.telefono_contacto, t.nombre as tipo_tramite
      FROM programas p
      LEFT JOIN instituciones i ON p.fk_institucion = i.id
      LEFT JOIN tipos_programa t ON p.fk_tipo = t.id
      WHERE p.id = ?
    `;
    const programa = await db.get(sqlPrograma, [id]);
    if (!programa) return null;

    const sqlRequisitos = `
      SELECT r.nombre 
      FROM programa_requisitos pr
      JOIN requisitos r ON pr.requisito_id = r.id
      WHERE pr.programa_id = ?
    `;
    const requisitos = await db.all(sqlRequisitos, [id]);

    return { ...programa, requisitos_lista: requisitos.map(r => r.nombre) };
  } catch (error) {
    console.error("❌ Error SQL Detalle:", error);
    return null;
  }
}