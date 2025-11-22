import json
import sqlite3
import pandas as pd

# 1. Configuración y Carga de Datos
db_name = "gobierno_relacional.db"
try:
    with open('temp.json', 'r', encoding='utf-8') as f:
        raw_data = json.load(f)
    data_list = raw_data['datosTablas']['h25_tra_ser_ps']
except FileNotFoundError:
    print("❌ Error: No se encuentra temp.json")
    exit()

# Conexión a BD
conn = sqlite3.connect(db_name)
cursor = conn.cursor()

# 2. Definición del Esquema (DDL)
# Habilitar Foreign Keys en SQLite
cursor.execute("PRAGMA foreign_keys = ON;")

sql_schema = """
-- Tablas Catálogo (Para no repetir textos)
CREATE TABLE IF NOT EXISTS instituciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    acronimo TEXT UNIQUE,
    nombre TEXT
);

CREATE TABLE IF NOT EXISTS categorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT UNIQUE
);

CREATE TABLE IF NOT EXISTS tipos_programa (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT UNIQUE
);

-- Tabla de Requisitos (Diccionario único de documentos)
CREATE TABLE IF NOT EXISTS requisitos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT UNIQUE
);

-- Tabla Principal
CREATE TABLE IF NOT EXISTS programas (
    id INTEGER PRIMARY KEY,  -- Usamos el ID original del JSON
    nombre TEXT,
    descripcion TEXT,
    objetivo TEXT,
    costo TEXT,
    tiempo_resolucion TEXT,
    fk_institucion INTEGER,
    fk_categoria INTEGER,
    fk_tipo INTEGER,
    FOREIGN KEY (fk_institucion) REFERENCES instituciones(id),
    FOREIGN KEY (fk_categoria) REFERENCES categorias(id),
    FOREIGN KEY (fk_tipo) REFERENCES tipos_programa(id)
);

-- Tabla Pivote (Muchos a Muchos: Un programa pide muchos requisitos)
CREATE TABLE IF NOT EXISTS programa_requisitos (
    programa_id INTEGER,
    requisito_id INTEGER,
    PRIMARY KEY (programa_id, requisito_id),
    FOREIGN KEY (programa_id) REFERENCES programas(id),
    FOREIGN KEY (requisito_id) REFERENCES requisitos(id)
);
"""
cursor.executescript(sql_schema)
print("✅ Tablas creadas exitosamente.")

# 3. Funciones de Ayuda para Normalizar
def get_or_create(table, field, value, extra_field=None, extra_value=None):
    """Busca un valor en una tabla catalogo, si no existe lo crea y devuelve el ID."""
    if not value or value == "Sin datos": return None
    
    # Buscar
    cursor.execute(f"SELECT id FROM {table} WHERE {field} = ?", (value,))
    result = cursor.fetchone()
    if result:
        return result[0]
    
    # Insertar si no existe
    if extra_field:
        cursor.execute(f"INSERT INTO {table} ({field}, {extra_field}) VALUES (?, ?)", (value, extra_value))
    else:
        cursor.execute(f"INSERT INTO {table} ({field}) VALUES (?)", (value,))
    return cursor.lastrowid

def limpiar_docs(texto):
    """Separa la string de documentos en una lista limpia."""
    if not texto or texto == "Sin datos" or texto == "Ninguno.": return []
    # Separa por comas, quita espacios y puntos finales
    return [x.strip().rstrip('.') for x in str(texto).split(',')]

# 4. Procesamiento de Datos
count = 0
for item in data_list:
    # A. Normalizar Catálogos y obtener FKs
    inst_id = get_or_create('instituciones', 'acronimo', item.get('institucion_acronimo'), 'nombre', item.get('institucion_encargada'))
    cat_id = get_or_create('categorias', 'nombre', item.get('categoria_programa'))
    tipo_id = get_or_create('tipos_programa', 'nombre', item.get('programas'))
    
    # B. Insertar Programa Principal
    try:
        cursor.execute("""
            INSERT OR REPLACE INTO programas 
            (id, nombre, descripcion, objetivo, costo, tiempo_resolucion, fk_institucion, fk_categoria, fk_tipo)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            item.get('id'),
            item.get('nombre_programa'),
            item.get('descripcion'),
            item.get('objetivo'),
            item.get('costo_servicio'),
            item.get('tiempo_resolucion'),
            inst_id,
            cat_id,
            tipo_id
        ))
    except sqlite3.IntegrityError as e:
        print(f"Error insertando programa {item.get('id')}: {e}")

    # C. Relación Muchos a Muchos (Requisitos)
    docs = limpiar_docs(item.get('documentos_requeridos'))
    for doc in docs:
        if len(doc) < 3: continue # Saltar basura como "y" o vacíos
        
        # 1. Obtener ID del requisito (o crearlo)
        req_id = get_or_create('requisitos', 'nombre', doc)
        
        # 2. Crear vinculo en tabla pivote
        try:
            cursor.execute("INSERT OR IGNORE INTO programa_requisitos (programa_id, requisito_id) VALUES (?, ?)", 
                           (item.get('id'), req_id))
        except:
            pass

    count += 1

conn.commit()
conn.close()
print(f"✅ Procesados {count} registros. Base de datos '{db_name}' lista.")