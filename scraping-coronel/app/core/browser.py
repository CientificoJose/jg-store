import os
from selenium import webdriver
from selenium.webdriver.chrome.options import Options

# Interceptor pasivo y liviano para capturar JSON de artículos (rubro/subrubro/marca)
# sin abrir app-articulo ni activar performance logs pesados.
CORONEL_API_INTERCEPTOR_JS = r"""
(function() {
  if (window.__coronel_interceptor_installed__) return;
  window.__coronel_interceptor_installed__ = true;
  window.__coronel_api_items__ = window.__coronel_api_items__ || {};
  window.__coronel_api_sample__ = window.__coronel_api_sample__ || null;
  window.__coronel_api_debug__ = window.__coronel_api_debug__ || [];

  function normKey(v) {
    return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function pickText(obj, keys) {
    if (!obj || typeof obj !== 'object') return '';
    for (var i = 0; i < keys.length; i++) {
      var val = obj[keys[i]];
      if (val == null) continue;
      if (typeof val === 'string' && val.trim()) return val.trim();
      if (typeof val === 'object') {
        var nested = val.descripcion || val.nombre || val.name || val.desc || val.titulo || val.label || val.denominacion;
        if (typeof nested === 'string' && nested.trim()) return nested.trim();
      }
    }
    return '';
  }

  function findArticleArray(data, depth) {
    if (!data || depth > 4) return null;
    if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
      var f = data[0];
      if (f.codigo || f.cod || f.codigoArticulo || f.codArt || f.artCod || f.sku || f.Codigo || f.CodigoArticulo || f.idArticulo) {
        return data;
      }
    }
    if (typeof data === 'object' && !Array.isArray(data)) {
      var candidates = ['data', 'items', 'content', 'articulos', 'productos', 'result', 'results', 'rows', 'list', 'lista', 'records', 'Articulos', 'Data', 'Items'];
      for (var i = 0; i < candidates.length; i++) {
        if (data[candidates[i]]) {
          var found = findArticleArray(data[candidates[i]], depth + 1);
          if (found) return found;
        }
      }
    }
    return null;
  }

  function ingestPayload(url, raw) {
    try {
      var parsed = null;
      if (typeof raw === 'string') {
        if (!raw || raw.length < 20) return;
        var trimmed = raw.trim();
        if (trimmed[0] !== '{' && trimmed[0] !== '[') return;
        parsed = JSON.parse(trimmed);
      } else if (raw && typeof raw === 'object') {
        parsed = raw;
      } else {
        return;
      }
      var arr = findArticleArray(parsed, 0);
      if (!arr || arr.length === 0) {
        if (window.__coronel_api_debug__.length < 10) {
          var topKeys = Array.isArray(parsed)
            ? ['Array(' + parsed.length + ')', parsed[0] && typeof parsed[0] === 'object' ? Object.keys(parsed[0]).slice(0, 12).join(',') : typeof parsed[0]]
            : Object.keys(parsed).slice(0, 15);
          window.__coronel_api_debug__.push({ url: String(url || '').slice(0, 160), keys: topKeys });
        }
        return;
      }

      // Evitar acumulación infinita de RAM en scrapings largos
      var store = window.__coronel_api_items__;
      if (Object.keys(store).length > 1000) {
        window.__coronel_api_items__ = {};
        store = window.__coronel_api_items__;
      }

      if (!window.__coronel_api_sample__) {
        try {
          window.__coronel_api_sample__ = {
            url: String(url || '').slice(0, 200),
            count: arr.length,
            keys: Object.keys(arr[0]).slice(0, 60),
            first: JSON.stringify(arr[0]).slice(0, 1400)
          };
        } catch (e) {}
      }

      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        if (!it || typeof it !== 'object') continue;
        var rawCode = it.codigo || it.cod || it.codigoArticulo || it.codArt || it.artCod || it.sku || it.Codigo || it.CodigoArticulo || '';
        var key = normKey(rawCode);
        if (!key) continue;
        store[key] = {
          categoria: pickText(it, ['categoria', 'Categoria', 'cat', 'departamento', 'Departamento', 'seccion', 'nombreCategoria', 'categoriaDescripcion', 'categoriaNombre', 'descCategoria', 'catDesc', 'rubroPadre']),
          subcategoria: pickText(it, ['subcategoria', 'subCategoria', 'SubCategoria', 'sub_categoria', 'rubro', 'Rubro', 'nombreRubro', 'rubroDescripcion', 'rubroNombre', 'descRubro', 'rubDesc', 'rubroDesc', 'linea', 'Linea']),
          sub_subcategoria: pickText(it, ['subsubcategoria', 'subSubCategoria', 'SubSubCategoria', 'sub_subcategoria', 'subrubro', 'subRubro', 'SubRubro', 'sub_rubro', 'nombreSubrubro', 'subrubroDescripcion', 'subrubroNombre', 'descSubrubro', 'subRubDesc', 'subrubroDesc', 'sublinea', 'familia', 'Familia', 'grupo', 'Grupo']),
          marca: pickText(it, ['marca', 'Marca', 'nombreMarca', 'marcaDescripcion', 'marcaNombre', 'descMarca', 'marDesc', 'marcaDesc', 'brand', 'fabricante'])
        };
      }
    } catch (e) {}
  }

  try {
    var origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function() {
        var reqUrl = typeof arguments[0] === 'string' ? arguments[0] : (arguments[0] && arguments[0].url) || '';
        return origFetch.apply(this, arguments).then(function(res) {
          try {
            var ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
            if (ct.indexOf('json') !== -1 || ct === '') {
              res.clone().text().then(function(t) { ingestPayload(reqUrl, t); }).catch(function() {});
            }
          } catch (e) {}
          return res;
        });
      };
    }
  } catch (e) {}

  try {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url) {
      this.__coronel_url__ = url;
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function() {
      this.addEventListener('load', function() {
        try {
          if (this.status >= 200 && this.status < 300) {
            if (!this.responseType || this.responseType === 'text') {
              ingestPayload(this.__coronel_url__, this.responseText);
            } else if (this.responseType === 'json') {
              ingestPayload(this.__coronel_url__, this.response);
            }
          }
        } catch (e) {}
      });
      return origSend.apply(this, arguments);
    };
  } catch (e) {}
})();
"""

def instalar_interceptor_api(driver):
    """Registra el interceptor pasivo XHR/fetch en la pestaña actual y en futuras cargas del documento."""
    try:
        driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {
            "source": CORONEL_API_INTERCEPTOR_JS
        })
    except Exception:
        pass
    try:
        driver.execute_script(CORONEL_API_INTERCEPTOR_JS)
    except Exception:
        pass

def get_chrome_driver(download_dir=None):
    """
    Inicializa y configura una instancia de Selenium WebDriver para Chrome
    de manera centralizada con opciones optimizadas para el scraping y las descargas.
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
    chrome_options.add_argument("--js-flags=--max-old-space-size=512")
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

    # Instalar interceptor pasivo de respuestas JSON para capturar subcategoría/marca sin abrir fichas
    instalar_interceptor_api(driver)

    return driver
