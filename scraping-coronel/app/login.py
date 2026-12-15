from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.common.by import By
from selenium.common.exceptions import TimeoutException
import time
from colorama import Fore
try:
    from tkinter import Tk, Button, Label
except ImportError:
    Tk = None
    Button = None
    Label = None

import threading
import os
import shutil
from datetime import datetime

try:
    from config import CORONEL_CUIT, CORONEL_PASSWORD
except ImportError:
    import sys
    from pathlib import Path
    sys.path.append(str(Path(__file__).parent.parent.resolve()))
    from config import CORONEL_CUIT, CORONEL_PASSWORD

# Variable global para controlar el estado del botón
button_clicked = False

def create_floating_button():
    global button_clicked
    if Tk is None:
        return
    try:
        root = Tk()
        root.title("Control de Scraping")
        root.overrideredirect(True)
        root.attributes('-topmost', True)
        
        def on_click():
            global button_clicked
            button_clicked = True
            root.destroy()
        
        btn = Button(root, text="CONTINUAR SCRAPING", 
                    bg="#4CAF50", fg="white",
                    font=('Arial', 12, 'bold'),
                    padx=25, pady=15,
                    command=on_click)
        btn.pack()
        
        # Posicionamiento
        root.geometry("220x70+20+{}".format(root.winfo_screenheight()-120))
        root.mainloop()
    except Exception:
        pass

def descargar_lista_precios(driver, download_dir):
    """
    Navega a la página de lista de precios y descarga el Excel
    """
    try:
        wait = WebDriverWait(driver, 15)
        
        # 1. Navegar a la página de lista de precios
        driver.get('https://coronelmayorista.com.ar/#/usuario/listaPrecios')

        # 2. Esperar y hacer click en el botón Exportar
        export_button = wait.until(EC.element_to_be_clickable(
            (By.XPATH, "//button[contains(@class, 'btn-exportar')]")
        ))
        driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", export_button)
        time.sleep(0.5)
        try:
            export_button.click()
        except Exception:
            driver.execute_script("arguments[0].click();", export_button)
        
        time.sleep(3)
        
        # 3. Esperar y hacer click en la opción Excel
        excel_option = wait.until(EC.element_to_be_clickable(
            (By.XPATH, "//button[@mat-menu-item]//span[contains(text(), 'Excel')]/..")
        ))
        driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", excel_option)
        time.sleep(0.5)
        try:
            excel_option.click()
        except Exception:
            driver.execute_script("arguments[0].click();", excel_option)
        
        # 4. Esperar activamente a que se complete la descarga (hasta 15s)
        def es_archivo_lista(nombre):
            n = nombre.lower().replace("-", " ").replace("_", " ")
            return ("lista" in n and "precios" in n) and (n.endswith(".xlsx") or n.endswith(".xls"))

        downloads_folder = os.path.join(os.path.expanduser("~"), "Downloads")
        latest_file = None

        for _ in range(15):
            # Si hay una descarga temporal activa (.crdownload), esperar
            crdownloads = []
            if os.path.exists(download_dir):
                crdownloads = [f for f in os.listdir(download_dir) if f.endswith(".crdownload")]
            if crdownloads:
                time.sleep(1)
                continue

            # Buscar en el directorio de descargas de Coronel
            if os.path.exists(download_dir):
                files = [f for f in os.listdir(download_dir) if es_archivo_lista(f)]
                if files:
                    latest_file = max([os.path.join(download_dir, f) for f in files], key=os.path.getctime)
                    break

            # Fallback en Downloads del usuario
            if os.path.exists(downloads_folder):
                files_fallback = [f for f in os.listdir(downloads_folder) if es_archivo_lista(f)]
                if files_fallback:
                    latest_file = max([os.path.join(downloads_folder, f) for f in files_fallback], key=os.path.getctime)
                    break

            time.sleep(1)
                
        if latest_file:
            # Crear nombre de archivo con timestamp
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            new_filename = f"lista_precios_{timestamp}.xlsx"
            new_path = os.path.join(download_dir, new_filename)
            
            # Renombrar si está en el mismo directorio, mover si viene de descargas
            if os.path.dirname(os.path.normpath(latest_file)) == os.path.normpath(download_dir):
                os.rename(latest_file, new_path)
            else:
                shutil.move(latest_file, new_path)
            print(Fore.GREEN + f"✔ Archivo detectado y guardado: {new_filename}" + Fore.RESET)
            return True
        else:
            print(Fore.RED + "✖ No se encontró el archivo descargado" + Fore.RESET)
            return False
            
    except Exception as e:
        print(Fore.RED + f"❌ Error descargando lista de precios: {str(e)}" + Fore.RESET)
        return False

def _find_first_element(driver, locators, timeout=25, clickable=True):
    """Intenta localizar el primer elemento disponible entre una lista de selectores de respaldo."""
    end_time = time.time() + timeout
    last_err = None
    while time.time() < end_time:
        for by, value in locators:
            try:
                elements = driver.find_elements(by, value)
                for el in elements:
                    if not el.is_displayed():
                        continue
                    if clickable and not el.is_enabled():
                        continue
                    return el
            except Exception as err:
                last_err = err
        time.sleep(0.4)
    raise TimeoutException(
        f"Ningún selector coincidió tras {timeout}s: {[loc[1] for loc in locators]}"
        + (f" ({last_err})" if last_err else "")
    )


def _save_login_diagnostic(driver, stage_label):
    """Guarda captura en preview.png e imprime diagnóstico útil de la página actual."""
    try:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        driver.save_screenshot(os.path.join(base_dir, "preview.png"))
    except Exception:
        pass
    try:
        current_url = driver.current_url
        title = driver.title
        body_snippet = driver.execute_script(
            "return (document.body && document.body.innerText ? document.body.innerText : '').replace(/\\s+/g, ' ').trim().slice(0, 260);"
        )
        print(
            Fore.YELLOW
            + f"🔎 Diagnóstico [{stage_label}] | URL: {current_url} | Título: {title} | Texto visible: {body_snippet}"
            + Fore.RESET,
            flush=True,
        )
    except Exception:
        pass


def login(driver, show_button=True):
    """
    Versión optimizada y resiliente del login para Coronel Mayorista que:
    - Usa CUIT y password (con selectores de respaldo y reintento automático)
    - Evita cuelgues en carga SPA y guarda diagnóstico + preview.png si falla
    - Descarga automáticamente la lista de precios
    """
    global button_clicked
    button_clicked = False
    try:
        print(Fore.YELLOW + "\nIniciando proceso de login..." + Fore.RESET, flush=True)

        if not CORONEL_CUIT or not CORONEL_PASSWORD:
            print(
                Fore.RED
                + "❌ Credenciales faltantes: verifica CORONEL_CUIT y CORONEL_PASSWORD en el entorno."
                + Fore.RESET,
                flush=True,
            )
            return False

        login_url = 'https://coronelmayorista.com.ar/#/sign-in'
        cuit_locators = [
            (By.CSS_SELECTOR, 'input[formcontrolname="usuarioCuit"]'),
            (By.CSS_SELECTOR, 'input[name*="cuit" i]'),
            (By.CSS_SELECTOR, 'input[placeholder*="cuit" i]'),
            (By.CSS_SELECTOR, 'input[type="text"]'),
            (By.CSS_SELECTOR, 'input[type="email"]'),
        ]
        password_locators = [
            (By.CSS_SELECTOR, 'input[formcontrolname="usuarioPassword"]'),
            (By.CSS_SELECTOR, 'input[type="password"]'),
        ]
        submit_locators = [
            (By.CSS_SELECTOR, 'button.btnIngresar'),
            (By.CSS_SELECTOR, 'button[type="submit"]'),
            (By.XPATH, "//button[contains(translate(normalize-space(.), 'INGRESAR', 'ingresar'), 'ingresar')]"),
        ]

        logged_in = False
        last_error = None

        for attempt in range(1, 3):
            stage = f"intento {attempt}/2 - carga"
            try:
                print(f"[1/5] Navegando a {login_url} (intento {attempt}/2)...", flush=True)
                try:
                    driver.get(login_url)
                except TimeoutException:
                    print(
                        Fore.YELLOW
                        + "⚠️ La carga completa demoró más de 35s; deteniendo recursos pendientes para continuar..."
                        + Fore.RESET,
                        flush=True,
                    )
                    try:
                        driver.execute_script("window.stop();")
                    except Exception:
                        pass

                time.sleep(2)
                _save_login_diagnostic(driver, f"post-carga intento {attempt}")

                # Si ya estaba autenticado y redirigió al home
                if '/#/home' in (driver.current_url or '').lower() or driver.find_elements(By.CSS_SELECTOR, 'li.nav-item.nav-usuario'):
                    logged_in = True
                    break

                # 2. Ingresar CUIT
                stage = "campo CUIT"
                print("[2/5] Buscando campo CUIT...", flush=True)
                cuit_field = _find_first_element(driver, cuit_locators, timeout=25, clickable=True)
                cuit_field.clear()
                cuit_field.send_keys(CORONEL_CUIT)

                # 3. Ingresar contraseña
                stage = "campo contraseña"
                print("[3/5] Ingresando contraseña...", flush=True)
                password_field = _find_first_element(driver, password_locators, timeout=15, clickable=True)
                password_field.clear()
                password_field.send_keys(CORONEL_PASSWORD)

                # 4. Click en Ingresar
                stage = "botón Ingresar"
                print("[4/5] Haciendo click en Ingresar...", flush=True)
                login_button = _find_first_element(driver, submit_locators, timeout=15, clickable=False)
                driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", login_button)
                time.sleep(0.5)
                try:
                    login_button.click()
                except Exception:
                    driver.execute_script("arguments[0].click();", login_button)

                # 5. Verificación positiva de login exitoso
                stage = "esperando /#/home"
                print("[5/5] Verificando redirección a /#/home...", flush=True)
                wait = WebDriverWait(driver, 25)
                wait.until(
                    lambda d: '/#/home' in (d.current_url or '').lower()
                    or len(d.find_elements(By.CSS_SELECTOR, 'li.nav-item.nav-usuario')) > 0
                )
                logged_in = True
                break
            except Exception as err:
                last_error = err
                print(
                    Fore.RED
                    + f"⚠️ Fallo en login [{stage}] (intento {attempt}/2): {type(err).__name__} - {str(err)}"
                    + Fore.RESET,
                    flush=True,
                )
                _save_login_diagnostic(driver, f"fallo {stage}")
                if attempt < 2:
                    time.sleep(2)

        if not logged_in:
            raise last_error if last_error else TimeoutException("No se pudo completar el login tras 2 intentos.")

        # Verificar presencia del elemento de usuario
        try:
            WebDriverWait(driver, 15).until(
                EC.presence_of_element_located((By.CSS_SELECTOR, 'li.nav-item.nav-usuario'))
            )
            print(Fore.GREEN + "✔ Login exitoso" + Fore.RESET, flush=True)
            
            # 6. Descargar lista de precios
            # Crear carpeta productos_coronel si no existe
            download_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'productos_coronel')
            os.makedirs(download_dir, exist_ok=True)
            
            if descargar_lista_precios(driver, download_dir):
                print(Fore.GREEN + "✔ Lista de precios descargada exitosamente" + Fore.RESET)
            else:
                print(Fore.RED + "✖ Error descargando lista de precios" + Fore.RESET)
                
            
            
            # 7. Continuar con el proceso normal
            print("[SCRAPER_STATUS:READY_FOR_SELECTION]", flush=True)
            driver.get('https://coronelmayorista.com.ar/#/home')
            
            # Directorios base para preview y señal
            base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            signal_file = os.path.join(base_dir, ".scraper_continue")
            preview_file = os.path.join(base_dir, "preview.png")

            # Limpiar señales previas si existían
            if os.path.exists(signal_file):
                try:
                    os.remove(signal_file)
                except Exception:
                    pass

            # Captura inicial de la pantalla para el Dashboard
            try:
                driver.save_screenshot(preview_file)
            except Exception:
                pass
            
            if show_button:
                print(Fore.YELLOW + "⚠ Navega a la categoría deseada y haz click en 'Continuar Scraping' en el Dashboard" + Fore.RESET, flush=True)
                print("[SCRAPER_STATUS:WAITING_USER_SELECTION]", flush=True)
                
                # Crear y ejecutar el botón Tkinter si está disponible en el entorno
                if Tk is not None:
                    try:
                        threading.Thread(target=create_floating_button, daemon=True).start()
                    except Exception:
                        pass
                
                # Esperar activamente por Tkinter o por la señal web del Dashboard
                loop_counter = 0
                while not button_clicked:
                    # Chequear si el Dashboard emitió la señal
                    if os.path.exists(signal_file):
                        button_clicked = True
                        try:
                            os.remove(signal_file)
                        except Exception:
                            pass
                        print(Fore.GREEN + "✔ Señal recibida desde el Dashboard: Continuando Scraping..." + Fore.RESET, flush=True)
                        break

                    # Actualizar captura de pantalla cada 1.5 segundos
                    loop_counter += 1
                    if loop_counter % 15 == 0:
                        try:
                            driver.save_screenshot(preview_file)
                        except Exception:
                            pass

                    time.sleep(0.1)
                
                # Actualizar screenshot al continuar
                try:
                    driver.save_screenshot(preview_file)
                except Exception:
                    pass
                print("[SCRAPER_STATUS:SCRAPING]", flush=True)
            
        except TimeoutException:
            print(Fore.RED + "✖ Error: No se ha iniciado sesión" + Fore.RESET)
            raise
        
        return True
        
    except Exception as e:
        print(Fore.RED + f"❌ Error inesperado: {type(e).__name__} - {str(e)}" + Fore.RESET)
        try:
            base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            driver.save_screenshot(os.path.join(base_dir, "preview.png"))
        except Exception:
            pass
        return False