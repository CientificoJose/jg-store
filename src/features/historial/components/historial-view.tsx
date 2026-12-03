'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

interface ActivityLogRow {
  id: string;
  created_at: string;
  section: 'scraping_stock' | 'products_prices' | 'images_banners' | 'store_config';
  action: string;
  title: string;
  actor: string;
  details: Record<string, any>;
}

const SECTIONS = [
  { id: 'all', label: 'Todo el Historial' },
  { id: 'scraping_stock', label: 'Scraping & Stock (Refill)' },
  { id: 'products_prices', label: 'Productos y Precios' },
  { id: 'images_banners', label: 'Imágenes y Banners' },
  { id: 'store_config', label: 'Configuración' }
] as const;

const SECTION_BADGE: Record<string, { label: string; cls: string }> = {
  scraping_stock: {
    label: 'Scraping & Refill',
    cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
  },
  products_prices: {
    label: 'Productos & Precios',
    cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30'
  },
  images_banners: {
    label: 'Imágenes & Banners',
    cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30'
  },
  store_config: {
    label: 'Configuración',
    cls: 'bg-purple-500/15 text-purple-400 border-purple-500/30'
  }
};

export function HistorialView() {
  const [activeSection, setActiveSection] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [logs, setLogs] = useState<ActivityLogRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cronInfo, setCronInfo] = useState<any>(null);
  const [isTriggeringRefill, setIsTriggeringRefill] = useState<boolean>(false);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('section', activeSection);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      const res = await fetch(`/api/activity-logs?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch {
      toast.error('No se pudo cargar el historial de actividad');
    } finally {
      setIsLoading(false);
    }
  }, [activeSection, searchQuery]);

  const fetchCronInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/scraper/cron', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setCronInfo(data);
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    fetchCronInfo();
  }, [fetchCronInfo]);

  const handleActivateSaturdaySchedule = async () => {
    try {
      const res = await fetch('/api/scraper/cron', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: true,
          schedule_mode: 'weekly',
          weekly_day: 5,
          weekly_hour: 3,
          weekly_minute: 0,
          margen_minorista: 100,
          margen_mayorista: 40
        })
      });
      if (!res.ok) throw new Error('No se pudo guardar la programación semanal');
      const updated = await res.json();
      setCronInfo(updated);
      toast.success('Programación semanal activada: Sábados 03:00 AM (100% Detal / 40% Mayor)');
    } catch (err: any) {
      toast.error(err?.message || 'Error al activar programación');
    }
  };

  const handleRunManualRefill = async () => {
    setIsTriggeringRefill(true);
    try {
      const res = await fetch('/api/scraper/migrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'all',
          default_retail_margin: 100,
          default_wholesale_margin: 40,
          price_strategy: 'only_new',
          triggered_by: 'Refill Manual (Historial)'
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Error ejecutando refill');
      toast.success(data.message || 'Refill sincronizado correctamente');
      fetchLogs();
    } catch (err: any) {
      toast.error(err?.message || 'Error al sincronizar stock');
    } finally {
      setIsTriggeringRefill(false);
    }
  };

  const handleExportCsv = () => {
    if (logs.length === 0) return;
    const rows = [
      ['Fecha', 'Seccion', 'Accion', 'Titulo', 'Responsable', 'Detalles'].join(','),
      ...logs.map((l) =>
        [
          new Date(l.created_at).toLocaleString('es-AR'),
          l.section,
          l.action,
          `"${(l.title || '').replace(/"/g, '""')}"`,
          `"${(l.actor || '').replace(/"/g, '""')}"`,
          `"${JSON.stringify(l.details || {}).replace(/"/g, '""')}"`
        ].join(',')
      )
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `historial-jg-store-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8 font-gotham">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bebas tracking-wide text-foreground">
            Historial, Auditoría y Control de Stock (Refill)
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Registro unificado de sincronizaciones semanales, ediciones de precios/stock, imágenes y cambios de configuración.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchLogs} className="cursor-pointer">
            <Icons.refresh className="w-4 h-4 mr-1.5" />
            Actualizar
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={logs.length === 0} className="cursor-pointer">
            Exportar CSV
          </Button>
          <Button
            size="sm"
            onClick={handleRunManualRefill}
            disabled={isTriggeringRefill}
            className="bg-[#E63946] hover:bg-[#d62839] text-white cursor-pointer"
          >
            {isTriggeringRefill ? 'Sincronizando...' : 'Ejecutar Refill Ahora'}
          </Button>
        </div>
      </div>

      {/* Tarjeta de Estado del Scraping Semanal */}
      <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`w-2.5 h-2.5 rounded-full ${cronInfo?.enabled ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            <h2 className="text-sm font-bold text-foreground">
              Scraping Automático Semanal (Sábados 03:00 AM ART)
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-mono">
              Márgenes nuevos: {cronInfo?.margen_minorista ?? 100}% Detal / {cronInfo?.margen_mayorista ?? 40}% Mayor
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {cronInfo?.next_run
              ? `Próxima ejecución programada: ${new Date(cronInfo.next_run).toLocaleString('es-AR')}`
              : 'Programación semanal aún no activada en el servidor de scraping.'}
          </p>
        </div>

        <Button
          variant={cronInfo?.enabled && cronInfo?.schedule_mode === 'weekly' ? 'outline' : 'default'}
          size="sm"
          onClick={handleActivateSaturdaySchedule}
          className="cursor-pointer shrink-0"
        >
          {cronInfo?.enabled && cronInfo?.schedule_mode === 'weekly'
            ? '✓ Sábados 03:00 AM Activo (Reaplicar)'
            : 'Activar Sábados 03:00 AM (100% / 40%)'}
        </Button>
      </div>

      {/* Pestañas por Sección + Buscador */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                activeSection === sec.id
                  ? 'bg-[#E63946] border-[#E63946] text-white shadow-sm'
                  : 'bg-card border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted/50'
              }`}
            >
              {sec.label}
            </button>
          ))}
        </div>

        <div className="w-full lg:w-72">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por SKU, título o acción..."
            className="text-xs h-9"
          />
        </div>
      </div>

      {/* Lista de Eventos */}
      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs text-muted-foreground">
            Cargando registros del historial...
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-foreground">
              Aún no hay movimientos registrados en esta sección
            </p>
            <p className="text-xs text-muted-foreground">
              Cada ejecución del scraper semanal, edición de producto, cambio de imagen o ajuste de configuración quedará guardado aquí automáticamente.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {logs.map((log) => {
              const badge = SECTION_BADGE[log.section] || {
                label: log.section,
                cls: 'bg-muted text-muted-foreground border-border'
              };
              const isExpanded = expandedId === log.id;
              return (
                <div key={log.id} className="p-4 hover:bg-muted/20 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {new Date(log.created_at).toLocaleString('es-AR')}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          • {log.actor}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-foreground">{log.title}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : log.id)}
                      className="text-xs font-semibold text-[#E63946] hover:underline self-start sm:self-center cursor-pointer shrink-0"
                    >
                      {isExpanded ? 'Ocultar detalle' : 'Ver detalle'}
                    </button>
                  </div>

                  {isExpanded && (
                    <pre className="mt-3 p-3 rounded-xl bg-muted/50 border border-border/60 text-[11px] font-mono overflow-x-auto text-foreground/90">
                      {JSON.stringify(log.details || {}, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
