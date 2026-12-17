import os
import sqlite3
import openpyxl
import json
from datetime import datetime
from contextlib import closing
from typing import List, Dict, Optional, Any
from app.core.models import Producto

def get_default_db_path() -> str:
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return os.path.join(base_dir, 'productos.db')

def asegurar_tabla_productos(db_path: Optional[str] = None):
    """
    Garantiza que la tabla 'productos' exista con todas las columnas necesarias
    para el soporte de precios (costo, minorista, mayorista) y jerarquía de categorías.
    Realiza auto-migración segura con ALTER TABLE si faltan columnas.
    """
    if not db_path:
        db_path = get_default_db_path()

    os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)

    with closing(sqlite3.connect(db_path)) as conn:
        cursor = conn.cursor()
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS productos (
                codigo TEXT PRIMARY KEY,
                codigo_barra TEXT,
                descripcion TEXT,
                precio TEXT,
                precio_costo REAL,
                margen_minorista REAL DEFAULT 40.0,
                margen_mayorista REAL DEFAULT 18.0,
                precio_minorista REAL,
                precio_mayorista REAL,
                precio_venta REAL,
                porcentaje_ganancia REAL,
                imagen_url TEXT,
                imagen_local TEXT,
                foto TEXT,
                variante TEXT,
                categoria TEXT,
                subcategoria TEXT,
                sub_subcategoria TEXT,
                categoria_ruta TEXT,
                categoria_slug TEXT,
                subcategoria_slug TEXT,
                sub_subcategoria_slug TEXT,
                categoria_niveles TEXT,
                nivel_profundidad INTEGER DEFAULT 1,
                stock INTEGER DEFAULT 1,
                peso_kg TEXT,
                ancho_cm TEXT,
                alto_cm TEXT,
                profundidad_cm TEXT,
                updated_at TEXT
            )
        ''')

        # Auto-migración si faltan columnas en una base de datos existente
        cursor.execute("PRAGMA table_info(productos)")
        existentes = {col[1] for col in cursor.fetchall()}

        columnas_a_verificar = [
            ("codigo_barra", "TEXT"),
            ("descripcion", "TEXT"),
            ("precio", "TEXT"),
            ("precio_costo", "REAL DEFAULT 0"),
            ("margen_minorista", "REAL DEFAULT 40.0"),
            ("margen_mayorista", "REAL DEFAULT 18.0"),
            ("precio_minorista", "REAL DEFAULT 0"),
            ("precio_mayorista", "REAL DEFAULT 0"),
            ("precio_venta", "REAL DEFAULT 0"),
            ("porcentaje_ganancia", "REAL DEFAULT 40.0"),
            ("imagen_url", "TEXT"),
            ("imagen_local", "TEXT"),
            ("foto", "TEXT"),
            ("variante", "TEXT"),
            ("categoria", "TEXT"),
            ("subcategoria", "TEXT"),
            ("sub_subcategoria", "TEXT"),
            ("categoria_ruta", "TEXT"),
            ("categoria_slug", "TEXT"),
            ("subcategoria_slug", "TEXT"),
            ("sub_subcategoria_slug", "TEXT"),
            ("categoria_niveles", "TEXT"),
            ("nivel_profundidad", "INTEGER DEFAULT 1"),
            ("stock", "INTEGER DEFAULT 1"),
            ("peso_kg", "TEXT"),
            ("ancho_cm", "TEXT"),
            ("alto_cm", "TEXT"),
            ("profundidad_cm", "TEXT"),
            ("imagenes_galeria", "TEXT DEFAULT '[]'"),
            ("has_variants", "INTEGER DEFAULT 0"),
            ("variantes", "TEXT DEFAULT '[]'"),
            ("marca", "TEXT DEFAULT ''"),
            ("updated_at", "TEXT")
        ]

        for col_name, col_type in columnas_a_verificar:
            if col_name not in existentes:
                try:
                    cursor.execute(f"ALTER TABLE productos ADD COLUMN {col_name} {col_type}")
                except Exception:
                    pass

        # Backfill automático de registros preexistentes que tenían precio como string
        try:
            cursor.execute("SELECT codigo, precio, categoria, subcategoria, sub_subcategoria FROM productos WHERE precio_costo IS NULL AND precio IS NOT NULL")
            filas = cursor.fetchall()
            for r_cod, r_prec, r_cat, r_sub, r_subsub in filas:
                if not r_prec:
                    continue
                try:
                    p_limpio = str(r_prec).replace('$', '').replace(' ', '').strip()
                    if ',' in p_limpio and '.' in p_limpio:
                        p_limpio = p_limpio.replace('.', '').replace(',', '.')
                    elif ',' in p_limpio:
                        p_limpio = p_limpio.replace(',', '.')
                    costo_val = float(p_limpio)
                    p_min = round(costo_val * 1.40, 2)
                    p_may = round(costo_val * 1.18, 2)
                    ruta = " > ".join([p for p in [r_cat, r_sub, r_subsub] if p])
                    cursor.execute("""
                        UPDATE productos SET
                            precio_costo = ?,
                            precio_minorista = ?,
                            precio_mayorista = ?,
                            precio_venta = ?,
                            porcentaje_ganancia = 40.0,
                            categoria_ruta = COALESCE(categoria_ruta, ?)
                        WHERE codigo = ?
                    """, (costo_val, p_min, p_may, p_min, ruta, r_cod))
                except Exception:
                    pass
        except Exception:
            pass

        conn.commit()

def inicializar_bd(excel_path: str = 'productos_coronel', db_path: Optional[str] = None) -> Optional[str]:
    """Inicializa la base de datos y cruza códigos de barra del Excel más reciente si existe."""
    try:
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        excel_dir = os.path.join(base_dir, excel_path)
        if not db_path:
            db_path = get_default_db_path()

        asegurar_tabla_productos(db_path)

        if not os.path.exists(excel_dir):
            return db_path

        # Buscar Excel más reciente
        archivos = [f for f in os.listdir(excel_dir) if f.lower().endswith('.xlsx')]
        if not archivos:
            return db_path

        archivo_reciente = max(archivos, key=lambda f: os.path.getmtime(os.path.join(excel_dir, f)))
        ruta_excel = os.path.join(excel_dir, archivo_reciente)

        with closing(sqlite3.connect(db_path)) as conn:
            cursor = conn.cursor()
            wb = openpyxl.load_workbook(ruta_excel, read_only=True, data_only=True)
            ws = wb.active

            # Auto-detectar columnas opcionales de rubro/subrubro/marca en el Excel
            rows_iter = ws.iter_rows(values_only=True)
            header_row = next(rows_iter, None) or ()
            headers_norm = [str(h or "").strip().upper() for h in header_row]
            if any(headers_norm):
                print(f"📊 [EXCEL] Columnas detectadas en {archivo_reciente}: {headers_norm[:15]}", flush=True)

            def _find_col(keywords):
                for idx, h in enumerate(headers_norm):
                    if any(kw == h or kw in h for kw in keywords):
                        return idx
                return None

            col_cod = _find_col(["CODIGO", "CÓDIGO", "COD.", "ARTICULO", "ARTÍCULO", "SKU"])
            if col_cod is None:
                col_cod = 0
            col_ean = _find_col(["BARRA", "EAN", "UPC", "COD_BARRA"])
            if col_ean is None:
                col_ean = 2
            col_sub = _find_col(["SUBCATEGORIA", "SUBCATEGORÍA", "SUB CATEGORIA", "RUBRO"])
            col_subsub = _find_col(["SUBRUBRO", "SUB RUBRO", "SUB_SUB", "LINEA", "LÍNEA", "FAMILIA"])
            col_marca = _find_col(["MARCA", "BRAND", "FABRICANTE"])
            # Evitar que col_sub apunte a SUBRUBRO si existe columna RUBRO exacta
            if col_sub == col_subsub:
                col_sub = _find_col(["SUBCATEGORIA", "SUBCATEGORÍA"]) or next((i for i, h in enumerate(headers_norm) if h == "RUBRO"), None)

            def _cell(row_vals, idx):
                if idx is None or idx >= len(row_vals) or row_vals[idx] is None:
                    return ""
                return str(row_vals[idx]).strip()

            for row_vals in rows_iter:
                codigo = _cell(row_vals, col_cod).replace(" ", "")
                if not codigo:
                    continue
                codigo_barra = _cell(row_vals, col_ean)
                excel_sub = _cell(row_vals, col_sub).upper()
                excel_subsub = _cell(row_vals, col_subsub).upper()
                excel_marca = _cell(row_vals, col_marca).upper()

                cursor.execute(
                    "INSERT OR IGNORE INTO productos (codigo, codigo_barra, subcategoria, sub_subcategoria, marca) VALUES (?, ?, ?, ?, ?)",
                    (codigo, codigo_barra, excel_sub, excel_subsub, excel_marca)
                )
                if codigo_barra or excel_sub or excel_subsub or excel_marca:
                    cursor.execute(
                        """
                        UPDATE productos SET
                            codigo_barra = COALESCE(NULLIF(?, ''), codigo_barra),
                            subcategoria = COALESCE(NULLIF(?, ''), subcategoria),
                            sub_subcategoria = COALESCE(NULLIF(?, ''), sub_subcategoria),
                            marca = COALESCE(NULLIF(?, ''), marca)
                        WHERE codigo = ?
                        """,
                        (codigo_barra, excel_sub, excel_subsub, excel_marca, codigo)
                    )

            wb.close()
            conn.commit()
            return db_path

    except Exception as e:
        print(f"Advertencia inicializando SQLite desde Excel: {str(e)}")
        if db_path:
            asegurar_tabla_productos(db_path)
            return db_path
        return None

def obtener_metadatos_producto(code: str, db_path: Optional[str] = None) -> Dict[str, str]:
    """Consulta rápida a SQLite para obtener código de barras, subcategorías y marca precargadas (ej. Excel o scrape previo)."""
    vacio = {"codigo_barra": "", "subcategoria": "", "sub_subcategoria": "", "marca": ""}
    if not code:
        return vacio
    if not db_path:
        db_path = get_default_db_path()
    try:
        clean = code.strip()
        sin_guion = clean.replace("-", "")
        with closing(sqlite3.connect(db_path)) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT codigo_barra, subcategoria, sub_subcategoria, marca FROM productos WHERE codigo = ? OR codigo = ? LIMIT 1",
                (clean, sin_guion)
            )
            result = cursor.fetchone()
            if result:
                return {
                    "codigo_barra": result[0] or "",
                    "subcategoria": result[1] or "",
                    "sub_subcategoria": result[2] or "",
                    "marca": result[3] or "",
                }
            return vacio
    except Exception:
        return vacio

def obtener_codigo_barra(code: str, db_path: Optional[str] = None) -> str:
    """Consulta rápida a SQLite para obtener el código de barras."""
    if not db_path:
        db_path = get_default_db_path()
    try:
        with closing(sqlite3.connect(db_path)) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT codigo_barra FROM productos WHERE codigo = ?",
                (code.strip(),)
            )
            result = cursor.fetchone()
            return result[0] if result and result[0] else ""
    except Exception as e:
        return ""

def consolidar_productos(todos_los_productos: List[Dict], db_path: Optional[str] = None):
    """
    Guarda todos los datos de productos en SQLite con soporte completo
    de precios originales, márgenes B2B/B2C y jerarquía de 3 niveles de categorías.
    """
    if not db_path:
        db_path = get_default_db_path()

    asegurar_tabla_productos(db_path)

    try:
        with closing(sqlite3.connect(db_path)) as conn:
            cursor = conn.cursor()

            for producto in todos_los_productos:
                codigo = producto.get('codigo', '')
                if not codigo:
                    continue

                codigo_barra = producto.get('codigo_de_barras', '')
                cursor.execute("INSERT OR IGNORE INTO productos (codigo, codigo_barra) VALUES (?, ?)", (codigo, codigo_barra))

                # Extraer o calcular precios y márgenes
                precio_costo = float(producto.get('precio_costo') or 0.0)
                if precio_costo == 0.0 and producto.get('precio'):
                    # Fallback parseo de precio string
                    try:
                        p_limpio = str(producto['precio']).replace('$', '').replace(' ', '')
                        if ',' in p_limpio and '.' in p_limpio:
                            p_limpio = p_limpio.replace('.', '').replace(',', '.')
                        elif ',' in p_limpio:
                            p_limpio = p_limpio.replace(',', '.')
                        precio_costo = float(p_limpio)
                    except Exception:
                        precio_costo = 0.0

                margen_minorista = float(producto.get('margen_minorista') or 40.0)
                margen_mayorista = float(producto.get('margen_mayorista') or 18.0)

                precio_minorista = float(producto.get('precio_minorista') or round(precio_costo * (1.0 + margen_minorista / 100.0), 2))
                precio_mayorista = float(producto.get('precio_mayorista') or round(precio_costo * (1.0 + margen_mayorista / 100.0), 2))

                # Categorías y jerarquía
                categoria = producto.get('categoria', '')
                subcategoria = producto.get('subcategoria', '')
                sub_subcategoria = producto.get('sub_subcategoria', '')

                categoria_ruta = producto.get('categoria_ruta', '')
                if not categoria_ruta:
                    partes = [p for p in [categoria, subcategoria, sub_subcategoria] if p]
                    categoria_ruta = " > ".join(partes)

                categoria_slug = producto.get('categoria_slug', '')
                subcategoria_slug = producto.get('subcategoria_slug', '')
                sub_subcategoria_slug = producto.get('sub_subcategoria_slug', '')

                categoria_niveles = producto.get('categoria_niveles', '')
                nivel_profundidad = int(producto.get('nivel_profundidad') or 1)

                foto = producto.get('imagen_local') or producto.get('imagen_url') or ""
                ahora = datetime.now().isoformat()

                # --- GESTIÓN INTELIGENTE DE VARIANTES Y GALERÍA FUSIONADA ---
                cursor.execute("SELECT variantes, imagenes_galeria, has_variants, imagen_url FROM productos WHERE codigo = ?", (codigo,))
                row_existente = cursor.fetchone()

                existentes_variantes = []
                existentes_galeria = []
                if row_existente:
                    try:
                        existentes_variantes = json.loads(row_existente[0] or '[]')
                    except Exception:
                        existentes_variantes = []
                    try:
                        existentes_galeria = json.loads(row_existente[1] or '[]')
                    except Exception:
                        existentes_galeria = []

                incoming_variantes = producto.get('variantes') or []
                if isinstance(incoming_variantes, str):
                    try:
                        incoming_variantes = json.loads(incoming_variantes)
                    except Exception:
                        incoming_variantes = []

                # Candado de unicidad de variante
                merged_variantes_dict = {}
                for ev in existentes_variantes:
                    k = (ev.get('variant_sku') or ev.get('color') or '').upper()
                    if k:
                        merged_variantes_dict[k] = ev

                for iv in incoming_variantes:
                    k = (iv.get('variant_sku') or iv.get('color') or '').upper()
                    if k:
                        merged_variantes_dict[k] = iv

                merged_variantes = list(merged_variantes_dict.values())

                # Galería combinada
                incoming_galeria = producto.get('imagenes_galeria') or []
                if isinstance(incoming_galeria, str):
                    try:
                        incoming_galeria = json.loads(incoming_galeria)
                    except Exception:
                        incoming_galeria = []

                merged_galeria_raw = existentes_galeria + incoming_galeria
                if producto.get('imagen_url'):
                    merged_galeria_raw.insert(0, producto.get('imagen_url'))
                merged_galeria = list(dict.fromkeys([u for u in merged_galeria_raw if u and isinstance(u, str)]))

                has_variants_flag = 1 if (len(merged_variantes) > 0 or producto.get('has_variants')) else 0

                cursor.execute("""
                    UPDATE productos SET
                        codigo_barra = COALESCE(NULLIF(?, ''), codigo_barra),
                        descripcion = ?,
                        precio = ?,
                        precio_costo = ?,
                        margen_minorista = ?,
                        margen_mayorista = ?,
                        precio_minorista = ?,
                        precio_mayorista = ?,
                        precio_venta = ?,
                        porcentaje_ganancia = ?,
                        imagen_url = ?,
                        imagen_local = ?,
                        foto = ?,
                        variante = ?,
                        has_variants = ?,
                        variantes = ?,
                        categoria = CASE WHEN ? IN ('', 'SIN CATEGORÍA') THEN COALESCE(NULLIF(categoria, ''), ?) ELSE ? END,
                        subcategoria = COALESCE(NULLIF(?, ''), subcategoria),
                        sub_subcategoria = COALESCE(NULLIF(?, ''), sub_subcategoria),
                        categoria_ruta = CASE WHEN NULLIF(?, '') IS NOT NULL OR COALESCE(NULLIF(subcategoria, ''), '') = '' THEN ? ELSE categoria_ruta END,
                        categoria_slug = CASE WHEN ? IN ('', 'sin-categoria') THEN COALESCE(NULLIF(categoria_slug, ''), ?) ELSE ? END,
                        subcategoria_slug = COALESCE(NULLIF(?, ''), subcategoria_slug),
                        sub_subcategoria_slug = COALESCE(NULLIF(?, ''), sub_subcategoria_slug),
                        categoria_niveles = CASE WHEN NULLIF(?, '') IS NOT NULL OR COALESCE(NULLIF(subcategoria, ''), '') = '' THEN ? ELSE categoria_niveles END,
                        nivel_profundidad = CASE WHEN ? > COALESCE(nivel_profundidad, 1) THEN ? ELSE COALESCE(nivel_profundidad, ?) END,
                        imagenes_galeria = ?,
                        marca = COALESCE(NULLIF(?, ''), marca),
                        stock = 1,
                        updated_at = ?
                    WHERE codigo = ?
                """, (
                    codigo_barra,
                    producto.get('descripcion', ''),
                    producto.get('precio', ''),
                    precio_costo,
                    margen_minorista,
                    margen_mayorista,
                    precio_minorista,
                    precio_mayorista,
                    precio_minorista,  # alias precio_venta
                    margen_minorista,  # alias porcentaje_ganancia
                    producto.get('imagen_url', ''),
                    producto.get('imagen_local', ''),
                    foto,
                    producto.get('variante', ''),
                    has_variants_flag,
                    json.dumps(merged_variantes, ensure_ascii=False),
                    categoria, categoria, categoria,
                    subcategoria,
                    sub_subcategoria,
                    subcategoria, categoria_ruta,
                    categoria_slug, categoria_slug, categoria_slug,
                    subcategoria_slug,
                    sub_subcategoria_slug,
                    subcategoria, categoria_niveles,
                    nivel_profundidad, nivel_profundidad, nivel_profundidad,
                    json.dumps(merged_galeria, ensure_ascii=False),
                    producto.get('marca', ''),
                    ahora,
                    codigo
                ))

            # Eliminar productos con descripción vacía
            cursor.execute("DELETE FROM productos WHERE descripcion = '' OR descripcion IS NULL")
            conn.commit()
            print(f"✔ Se consolidaron {len(todos_los_productos)} productos en SQLite con precios y jerarquía completos")
            return todos_los_productos

    except Exception as e:
        print(f"Error consolidando productos en SQLite: {str(e)}")
        return False

def actualizar_margenes_masivo(
    margen_minorista: Optional[float] = None,
    margen_mayorista: Optional[float] = None,
    categoria: Optional[str] = None,
    subcategoria: Optional[str] = None,
    codigos: Optional[List[str]] = None,
    db_path: Optional[str] = None
) -> Dict[str, Any]:
    """
    Recalcula masivamente los precios de venta en base a nuevos márgenes porcentuales
    sin necesidad de re-scrapear. Puede aplicarse por categoría, subcategoría o lista específica de códigos.
    """
    if not db_path:
        db_path = get_default_db_path()

    asegurar_tabla_productos(db_path)

    where_clauses = ["precio_costo IS NOT NULL", "precio_costo > 0"]
    params = []

    if codigos and len(codigos) > 0:
        placeholders = ",".join("?" for _ in codigos)
        where_clauses.append(f"codigo IN ({placeholders})")
        params.extend([c.strip() for c in codigos])
    else:
        if categoria:
            where_clauses.append("UPPER(categoria) = ?")
            params.append(categoria.strip().upper())
        if subcategoria:
            where_clauses.append("UPPER(subcategoria) = ?")
            params.append(subcategoria.strip().upper())

    where_sql = " AND ".join(where_clauses)

    with closing(sqlite3.connect(db_path)) as conn:
        cursor = conn.cursor()

        updates = []
        update_params = []

        if margen_minorista is not None:
            updates.append("margen_minorista = ?")
            update_params.append(float(margen_minorista))
            updates.append("precio_minorista = ROUND(precio_costo * (1.0 + ? / 100.0), 2)")
            update_params.append(float(margen_minorista))
            updates.append("precio_venta = ROUND(precio_costo * (1.0 + ? / 100.0), 2)")
            update_params.append(float(margen_minorista))
            updates.append("porcentaje_ganancia = ?")
            update_params.append(float(margen_minorista))

        if margen_mayorista is not None:
            updates.append("margen_mayorista = ?")
            update_params.append(float(margen_mayorista))
            updates.append("precio_mayorista = ROUND(precio_costo * (1.0 + ? / 100.0), 2)")
            update_params.append(float(margen_mayorista))

        if not updates:
            return {"updated": 0, "message": "No se especificaron márgenes a actualizar"}

        updates.append("updated_at = ?")
        update_params.append(datetime.now().isoformat())

        full_sql = f"UPDATE productos SET {', '.join(updates)} WHERE {where_sql}"
        cursor.execute(full_sql, update_params + params)
        affected = cursor.rowcount
        conn.commit()
        return {"updated": affected, "success": True}

def actualizar_stock_productos(
    codigos: List[str],
    nuevo_stock: int,
    db_path: Optional[str] = None
) -> Dict[str, Any]:
    """Actualiza el stock de una lista de productos en SQLite."""
    if not codigos:
        return {"updated": 0, "message": "No se especificaron códigos"}

    if not db_path:
        db_path = get_default_db_path()

    asegurar_tabla_productos(db_path)

    clean_codes = [c.strip() for c in codigos if c and c.strip()]
    if not clean_codes:
        return {"updated": 0, "message": "Lista de códigos vacía"}

    safe_stock = min(10, max(0, int(nuevo_stock)))

    with closing(sqlite3.connect(db_path)) as conn:
        cursor = conn.cursor()
        placeholders = ",".join("?" for _ in clean_codes)
        sql = f"UPDATE productos SET stock = ?, updated_at = ? WHERE codigo IN ({placeholders})"
        cursor.execute(sql, [safe_stock, datetime.now().isoformat()] + clean_codes)
        affected = cursor.rowcount
        conn.commit()
        return {"updated": affected, "success": True, "stock": safe_stock}

def eliminar_productos_db(
    codigos: List[str],
    db_path: Optional[str] = None
) -> Dict[str, Any]:
    """Elimina uno o múltiples productos de SQLite y remueve sus fotos locales si existen."""
    if not codigos:
        return {"deleted": 0, "message": "No se especificaron códigos"}

    if not db_path:
        db_path = get_default_db_path()

    asegurar_tabla_productos(db_path)

    clean_codes = [c.strip() for c in codigos if c and c.strip()]
    if not clean_codes:
        return {"deleted": 0, "message": "Lista de códigos vacía"}

    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    img_dir = os.path.join(base_dir, "img-scraping")

    with closing(sqlite3.connect(db_path)) as conn:
        cursor = conn.cursor()
        placeholders = ",".join("?" for _ in clean_codes)

        # Buscar fotos locales asociadas para limpiarlas
        try:
            cursor.execute(f"SELECT foto, imagen_local FROM productos WHERE codigo IN ({placeholders})", clean_codes)
            for row in cursor.fetchall():
                for f in row:
                    if f and os.path.exists(img_dir):
                        fname = os.path.basename(str(f).replace("\\", "/"))
                        local_fpath = os.path.join(img_dir, fname)
                        if os.path.exists(local_fpath):
                            try:
                                os.remove(local_fpath)
                            except Exception:
                                pass
        except Exception:
            pass

        # Eliminar registros
        sql = f"DELETE FROM productos WHERE codigo IN ({placeholders})"
        cursor.execute(sql, clean_codes)
        affected = cursor.rowcount
        conn.commit()
        return {"deleted": affected, "success": True}

def obtener_productos_de_db(db_path: Optional[str] = None) -> List[Dict]:
    """Obtiene todos los productos de SQLite como diccionarios con todos los atributos."""
    if not db_path:
        db_path = get_default_db_path()

    asegurar_tabla_productos(db_path)

    try:
        with closing(sqlite3.connect(db_path)) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM productos")
            rows = cursor.fetchall()
            return [dict(row) for row in rows]
    except Exception as e:
        print(f"Error leyendo productos de SQLite: {str(e)}")
        return []

def obtener_productos_objetos(db_path: Optional[str] = None) -> List[Producto]:
    """Obtiene todos los productos de SQLite como objetos Pydantic Producto fuertemente tipados."""
    if not db_path:
        db_path = get_default_db_path()

    asegurar_tabla_productos(db_path)

    try:
        with closing(sqlite3.connect(db_path)) as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM productos")
            rows = cursor.fetchall()
            return [Producto.from_row(row) for row in rows]
    except Exception as e:
        print(f"Error leyendo productos tipados de SQLite: {str(e)}")
        return []

def actualizar_dimensiones_en_bd(productos: List[Dict], dimensiones: List[Dict], db_path: Optional[str] = None):
    """Actualiza la base de datos SQLite con las dimensiones de envío."""
    if not db_path:
        db_path = get_default_db_path()

    try:
        with closing(sqlite3.connect(db_path)) as conn:
            cursor = conn.cursor()
            for producto, dim in zip(productos, dimensiones):
                cursor.execute("""
                    UPDATE productos SET
                        peso_kg = ?,
                        ancho_cm = ?,
                        alto_cm = ?,
                        profundidad_cm = ?
                    WHERE codigo = ?
                """, (
                    dim.get('peso_kg', ''),
                    dim.get('ancho_cm', ''),
                    dim.get('alto_cm', ''),
                    dim.get('profundidad_cm', ''),
                    producto['codigo']
                ))
            conn.commit()
            print(f"Actualizadas dimensiones para {len(dimensiones)} productos")
    except Exception as e:
        print(f"Error actualizando dimensiones en SQLite: {str(e)}")
