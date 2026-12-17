import os
import time
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


def reciclar_pestana(driver, target_url, wait_selector=".col-art .card-product, .itemsBlock", timeout=15):
    """
    Abre una pestaña limpia en target_url usando CDP Target.createTarget y cierra la(s) anterior(es)
    (incluso si la pestaña previa crasheó) para liberar por completo la RAM de Angular.
    """
    try:
        old_handles = []
        try:
            old_handles = list(driver.window_handles)
        except Exception:
            pass

        # Usar CDP Target.createTarget evita comunicarse con una pestaña crasheada
        new_handle = None
        try:
            res = driver.execute_cdp_cmd("Target.createTarget", {"url": target_url or "about:blank"})
            target_id = res.get("targetId")
            if target_id:
                new_handle = target_id
        except Exception:
            pass

        if not new_handle:
            driver.switch_to.new_window('tab')
            new_handle = driver.current_window_handle

        driver.switch_to.window(new_handle)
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

        if wait_selector:
            WebDriverWait(driver, timeout).until(
                EC.presence_of_element_located((By.CSS_SELECTOR, wait_selector))
            )
            time.sleep(0.8)
        return True
    except Exception as err:
        print(f"⚠ reciclar_pestana falló: {err}", flush=True)
        return False


def get_chrome_driver(download_dir=None):
    """
    Inicializa y configura una instancia de Selenium WebDriver para Chrome
    optimizado para deep scraping estable en Docker (sin tab crashed).
    """
    chrome_options = Options()
    chrome_options.page_load_strategy = "eager"
    chrome_options.add_argument("--start-maximized")
    chrome_options.add_argument("--disable-extensions")
    chrome_options.add_argument("--log-level=3")
    chrome_options.add_experimental_option("excludeSwitches", ["enable-logging", "enable-automation"])
    chrome_options.add_experimental_option("useAutomationExtension", False)
    chrome_options.add_argument("--disable-blink-features=AutomationControlled")
    chrome_options.add_argument("--disable-logging")
    chrome_options.add_argument("--disable-dev-shm-usage")
    chrome_options.add_argument("--no-sandbox")
    chrome_options.add_argument("--disable-gpu")
    chrome_options.add_argument("--disable-software-rasterizer")
    chrome_options.add_argument("--disable-background-networking")
    chrome_options.add_argument("--disable-default-apps")
    chrome_options.add_argument("--disable-sync")
    chrome_options.add_argument("--disable-translate")
    chrome_options.add_argument("--mute-audio")
    chrome_options.add_argument("--no-first-run")
    chrome_options.add_argument("--renderer-process-limit=2")
    # Evitar que Chrome retenga snapshots completos de páginas previas en RAM al hacer history.back()
    chrome_options.add_argument("--disable-features=BackForwardCache")
    chrome_options.add_argument("--js-flags=--max-old-space-size=768")
    chrome_options.add_argument("--disk-cache-size=1")
    chrome_options.add_argument("--media-cache-size=1")
    chrome_options.add_argument("--window-size=1280,800")
    chrome_options.add_argument(
        "--user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    )

    # Configurar directorio de descarga
    if not download_dir:
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        download_dir = os.path.join(base_dir, "productos_coronel")

    os.makedirs(download_dir, exist_ok=True)

    chrome_options.add_experimental_option("prefs", {
        "download.default_directory": os.path.normpath(download_dir),
        "download.prompt_for_download": False,
        "download.directory_upgrade": True,
        "safebrowsing.enabled": True
    })

    driver = webdriver.Chrome(options=chrome_options)
    driver.set_page_load_timeout(35)
    driver.set_script_timeout(30)

    # Asegurar que Chrome permita descargas automáticas en Linux / Docker
    try:
        driver.execute_cdp_cmd("Page.setDownloadBehavior", {
            "behavior": "allow",
            "downloadPath": os.path.normpath(download_dir)
        })
    except Exception:
        pass

    return driver
