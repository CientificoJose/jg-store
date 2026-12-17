from colorama import Fore, Style
from .scraping_product import scraping_product, esperar_subida_imagenes
from app.core.browser import instalar_interceptor_api
from app.core.logger import registrar_error
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
import time

def boton_esta_deshabilitado(btn):
    """
    Verifica si el botón 'siguiente' está deshabilitado en Coronel Mayorista,
    sin depender de clases cosméticas como 'btn-shadow'.
    """
    try:
        if not btn.is_enabled():
            return True

        dis_attr = btn.get_attribute("disabled")
        if dis_attr is not None and str(dis_attr).strip().lower() in ["true", "disabled", ""]:
            return True

        aria_dis = btn.get_attribute("aria-disabled")
        if aria_dis is not None and str(aria_dis).strip().lower() == "true":
            return True

        classes = (btn.get_attribute("class") or "").lower().split()
        if "disabled" in classes or "btn-disabled" in classes:
            return True

        return False
    except Exception:
        return True

def _reciclar_pestana(driver, target_url):
    """Abre una pestaña limpia en target_url y cierra la anterior (incluso si la anterior crasheó)."""
    try:
        old_handles = []
        try:
            old_handles = list(driver.window_handles)
        except Exception:
            pass

        # Usar CDP Target.createTarget en about:blank para poder instalar el interceptor XHR antes de navegar
        new_handle = None
        try:
            res = driver.execute_cdp_cmd("Target.createTarget", {"url": "about:blank"})
            target_id = res.get("targetId")
            if target_id:
                new_handle = target_id
        except Exception:
            pass

        if not new_handle:
            driver.switch_to.new_window('tab')
            new_handle = driver.current_window_handle

        driver.switch_to.window(new_handle)
        instalar_interceptor_api(driver)
        for h in old_handles:
            if h != new_handle:
                try:
                    driver.switch_to.window(h)
                    driver.close()
                except Exception:
                    pass
        driver.switch_to.window(new_handle)

        if target_url and driver.current_url != target_url:
            driver.get(target_url)

        WebDriverWait(driver, 15).until(
            EC.presence_of_element_located((By.CSS_SELECTOR, ".col-art .card-product, .itemsBlock"))
        )
        time.sleep(1.0)
        return True
    except Exception as err:
        print(Fore.YELLOW + f"⚠ _reciclar_pestana falló: {err}" + Fore.RESET, flush=True)
        return False


def scraping_all_product(driver):
    """
    Extrae información de productos de TODAS las páginas disponibles con verificación robusta
    anti-falsos positivos en el botón de paginación 'siguiente'.
    
    Args:
        driver: Instancia de Selenium WebDriver
        
    Returns:
        Lista de diccionarios con información de todos los productos y categoría
    """
    all_products = []
    categoria = None
    db_path = None
    page_number = 1
    
    while True:
        print(Fore.YELLOW + f"\nProcesando página {page_number}..." + Fore.RESET, flush=True)
        try:
            last_page_url = driver.current_url
        except Exception:
            last_page_url = None
        
        # Actualizar captura de pantalla para el Dashboard (solo cada 2 páginas para ahorrar RAM)
        if page_number == 1 or page_number % 2 == 0:
            try:
                import os
                base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
                driver.save_screenshot(os.path.join(base_dir, "preview.png"))
            except Exception:
                pass

        try:
            scraping_product.last_partial_products = []
            current_products, page_cat, page_db = scraping_product(driver)
            if page_cat:
                categoria = page_cat
            if page_db:
                db_path = page_db
        except Exception as scrape_err:
            partial = getattr(scraping_product, "last_partial_products", []) or []
            if partial:
                all_products.extend(partial)
                print(Fore.YELLOW + f"💾 Rescatados {len(partial)} productos parciales de la página {page_number} antes del error." + Fore.RESET, flush=True)

            err_low = str(scrape_err).lower()
            if ("tab crashed" in err_low or "invalid session" in err_low) and last_page_url:
                print(Fore.CYAN + f"🔄 [AUTO-RECUPERACIÓN] Reiniciando pestaña de Chrome tras tab crashed en página {page_number}..." + Fore.RESET, flush=True)
                if _reciclar_pestana(driver, last_page_url):
                    print(Fore.GREEN + "✔ Pestaña recuperada; avanzando a la siguiente página..." + Fore.RESET, flush=True)
                    current_products = partial
                else:
                    print(Fore.RED + f"🚨 No se pudo recuperar la pestaña en página {page_number}: {str(scrape_err)}" + Fore.RESET, flush=True)
                    registrar_error(f"Error extrayendo página {page_number}", scrape_err)
                    break
            else:
                print(Fore.RED + f"🚨 Error extrayendo página {page_number}: {str(scrape_err)}" + Fore.RESET, flush=True)
                registrar_error(f"Error extrayendo página {page_number}", scrape_err)
                if all_products:
                    print(Fore.YELLOW + f"💾 Conservando {len(all_products)} productos ya recolectados antes del error..." + Fore.RESET, flush=True)
                break
        
        if not current_products:
            print(Fore.GREEN + f"✔ No se encontraron más productos en la página {page_number}. Fin del catálogo alcanzado con éxito." + Fore.RESET)
            break
            
        all_products.extend(current_products)

        # Liberar caché de red y heap JS de Chrome entre páginas
        try:
            driver.execute_cdp_cmd("Network.clearBrowserCache", {})
            driver.execute_cdp_cmd("HeapProfiler.collectGarbage", {})
        except Exception:
            pass
        
        try:
            current_url = driver.current_url
            boton_siguiente = None
            
            # Reintentar hasta 4 veces la verificación del botón siguiente
            next_locators = [
                (By.ID, "siguiente"),
                (By.CSS_SELECTOR, "button[aria-label*='siguiente' i], a[aria-label*='siguiente' i]"),
                (By.XPATH, "//button[contains(translate(normalize-space(.), 'SIGUIENTE', 'siguiente'), 'siguiente')]"),
            ]
            last_btn_diag = "no encontrado"
            for intento_check in range(4):
                try:
                    # 1. Scroll al fondo de la página
                    driver.execute_script("window.scrollTo(0, document.body.scrollHeight);")
                    time.sleep(0.8)

                    # 2. Localizar botón 'siguiente' con selectores de respaldo
                    btn = None
                    for by, val in next_locators:
                        found = driver.find_elements(by, val)
                        visible = [el for el in found if el.is_displayed()]
                        if visible:
                            btn = visible[0]
                            break
                        if found and not btn:
                            btn = found[0]

                    if btn is None:
                        last_btn_diag = "selector #siguiente no encontrado en DOM"
                        time.sleep(1.2)
                        continue

                    # 3. Scroll enfocado directo al botón para forzar a Angular a evaluar su estado
                    driver.execute_script("arguments[0].scrollIntoView({behavior: 'instant', block: 'center'});", btn)
                    time.sleep(0.6)

                    last_btn_diag = (
                        f"class='{btn.get_attribute('class')}' "
                        f"disabled='{btn.get_attribute('disabled')}' "
                        f"enabled={btn.is_enabled()}"
                    )

                    if boton_esta_deshabilitado(btn):
                        print(Fore.YELLOW + f"⏳ Comprobando botón siguiente (intento {intento_check + 1}/4 | {last_btn_diag}): deshabilitado, re-verificando..." + Fore.RESET, flush=True)
                        time.sleep(1.2)
                        continue
                    else:
                        boton_siguiente = btn
                        break
                except Exception as check_err:
                    last_btn_diag = f"{type(check_err).__name__}: {check_err}"
                    time.sleep(1)
            
            if boton_siguiente is None:
                print(Fore.GREEN + f"✅ Fin de paginación ({last_btn_diag}) - última página alcanzada." + Fore.RESET, flush=True)
                break
                
            # Avanzar a la siguiente página
            print(Fore.CYAN + f"➡ Avanzando a la página {page_number + 1}..." + Fore.RESET)
            try:
                driver.execute_script("arguments[0].click();", boton_siguiente)
            except Exception:
                boton_siguiente.click()
            
            # Esperar cambio de página de forma robusta
            try:
                first_sku = current_products[0]['codigo'] if current_products else None
                
                def next_page_loaded(d):
                    if d.current_url != current_url:
                        return True
                    try:
                        new_first_product = d.find_element(By.CSS_SELECTOR, ".col-art .card-product")
                        new_sku = new_first_product.find_element(By.CSS_SELECTOR, ".span-codigo").text.replace("Código: ", "").strip()
                        return new_sku != first_sku
                    except Exception:
                        return False

                WebDriverWait(driver, 14).until(next_page_loaded)
                time.sleep(1.5)  # Estabilización tras cargar la nueva página
                page_number += 1
                if page_number % 2 == 1 and driver.current_url != current_url:
                    if _reciclar_pestana(driver, driver.current_url):
                        print(Fore.CYAN + f"🧹 [MEMORIA] Pestaña reciclada en página {page_number} para evitar tab crashed." + Fore.RESET, flush=True)
            except Exception:
                print(Fore.YELLOW + "⚠️ Tiempo de espera de cambio de página superado, verificando si cargaron productos..." + Fore.RESET)
                time.sleep(2)
                cards = driver.find_elements(By.CSS_SELECTOR, ".col-art .card-product")
                if cards:
                    page_number += 1
                else:
                    print(Fore.RED + "❌ No se detectaron productos nuevos en la siguiente página - finalizando scraping." + Fore.RESET)
                    break
                
        except Exception as e:
            print(Fore.RED + f"🚨 Error crítico en paginación: {str(e)}" + Fore.RESET)
            registrar_error("Error crítico en paginación de scraping", e)
            print(Fore.YELLOW + "Terminando scraping por seguridad" + Fore.RESET)
            break
            
    # Asegurar que todas las imágenes en segundo plano terminen de subirse antes de consolidar
    try:
        esperar_subida_imagenes()
    except Exception:
        pass

    print(Fore.GREEN + f"\nSCRAPING COMPLETADO - {len(all_products)} productos recolectados en total" + Fore.RESET)
    # Ordenar los productos por código (de mayor a menor) antes de retornar
    all_products.sort(key=lambda x: x['codigo'], reverse=True)
    return all_products, categoria, db_path
