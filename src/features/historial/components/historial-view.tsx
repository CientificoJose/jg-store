'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useUser } from '@clerk/nextjs';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

type SectionType =
  | 'access_auth'
  | 'manual_note'
  | 'scraping_stock'
  | 'products_prices'
  | 'images_banners'
  | 'store_config';

interface ActivityLogRow {
  id: string;
  created_at: string;
  section: SectionType;
  action: string;
  title: string;
  actor: string;
  details: Record<string, any>;
}

const SECTIONS = [
  { id: 'all', label: 'Toda la Bitácora' },
  { id: 'access_auth', label: 'Accesos / Sesiones' },
  { id: 'manual_note', label: 'Notas Manuales' },
  { id: 'scraping_stock', label: 'Scraping & Stock' },
  { id: 'products_prices', label: 'Productos y Precios' },
  { id: 'images_banners', label: 'Imágenes y Banners' },
  { id: 'store_config', label: 'Configuración' }
] as const;

const SECTION_BADGE: Record<string, { label: string; cls: string; dot: string }> = {
  access_auth: {
    label: 'Acceso / Sesión',
    cls: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
    dot: 'bg-cyan-500'
  },
  manual_note: {
    label: 'Nota Manual',
    cls: 'bg-[#E63946]/15 text-[#E63946] border-[#E63946]/30',
    dot: 'bg-[#E63946]'
  },
  scraping_stock: {
    label: 'Scraping & Stock',
    cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    dot: 'bg-emerald-500'
  },
  products_prices: {
    label: 'Productos & Precios',
    cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    dot: 'bg-blue-500'
  },
  images_banners: {
    label: 'Imágenes & Banners',
    cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    dot: 'bg-amber-500'
  },
  store_config: {
    label: 'Configuración',
    cls: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    dot: 'bg-purple-500'
  }
};

function formatDayHeader(isoDate: string): string {
  const date = new Date(isoDate);
  const now = new Date();
  const todayStr = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (date.toDateString() === todayStr) return 'Hoy';
  if (date.toDateString() === yesterday.toDateString()) return 'Ayer';

  return date.toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export function HistorialView() {
  const { user } = useUser();
  const [activeSection, setActiveSection] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [logs, setLogs] = useState<ActivityLogRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Estado del formulario de nueva anotación manual en la bitácora
  const [showNoteForm, setShowNoteForm] = useState<boolean>(false);
  const [noteTitle, setNoteTitle] = useState<string>('');
  const [noteBody, setNoteBody] = useState<string>('');
  const [noteActor, setNoteActor] = useState<string>('Administrador');
  const [noteSection, setNoteSection] = useState<SectionType>('manual_note');
  const [isSavingNote, setIsSavingNote] = useState<boolean>(false);

  useEffect(() => {
    if (user) {
      const email = user.primaryEmailAddress?.emailAddress || '';
      const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
      const label = fullName && email ? `${fullName} (${email})` : fullName || email;
      if (label) setNoteActor(label);
    }
  }, [user]);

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
      toast.error('No se pudo cargar la bitácora');
    } finally {
      setIsLoading(false);
    }
  }, [activeSection, searchQuery]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) {
      toast.error('Escribe un título o resumen para la anotación');
      return;
    }

    setIsSavingNote(true);
    try {
      const res = await fetch('/api/activity-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          section: noteSection,
          action: 'bitacora_entry',
          title: noteTitle.trim(),
          actor: noteActor.trim() || 'Administrador',
          details: noteBody.trim() ? { nota: noteBody.trim() } : {}
        })
      });
      if (!res.ok) throw new Error('No se pudo guardar en la bitácora');
      toast.success('Anotación registrada en la bitácora');
      setNoteTitle('');
      setNoteBody('');
      setShowNoteForm(false);
      fetchLogs();
    } catch (err: any) {
      toast.error(err?.message || 'Error guardando la anotación');
    } finally {
      setIsSavingNote(false);
    }
  };

  // Agrupar entradas cronológicamente por día para vista tipo Bitácora
  const groupedByDay = useMemo(() => {
    const groups: { dayLabel: string; items: ActivityLogRow[] }[] = [];
    const map = new Map<string, ActivityLogRow[]>();

    for (const log of logs) {
      const key = new Date(log.created_at).toDateString();
      if (!map.has(key)) {
        const list: ActivityLogRow[] = [];
        map.set(key, list);
        groups.push({ dayLabel: formatDayHeader(log.created_at), items: list });
      }
      map.get(key)!.push(log);
    }
    return groups;
  }, [logs]);

  const handleExportCsv = () => {
    if (logs.length === 0) return;
    const rows = [
      ['Fecha', 'Hora', 'Seccion', 'Accion', 'Titulo', 'Responsable', 'Detalles'].join(','),
      ...logs.map((l) => {
        const d = new Date(l.created_at);
        return [
          d.toLocaleDateString('es-AR'),
          d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
          l.section,
          l.action,
          `"${(l.title || '').replace(/"/g, '""')}"`,
          `"${(l.actor || '').replace(/"/g, '""')}"`,
          `"${JSON.stringify(l.details || {}).replace(/"/g, '""')}"`
        ].join(',');
      })
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bitacora-jg-store-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8 font-gotham">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bebas tracking-wide text-foreground">
            Bitácora de Operaciones y Cambios
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Diario cronológico de todo lo ocurrido en la tienda: anotaciones del equipo, cambios en productos, banners, configuración y sincronizaciones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchLogs} className="cursor-pointer">
            <Icons.refresh className="w-4 h-4 mr-1.5" />
            Actualizar
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="cursor-pointer"
          >
            Exportar CSV
          </Button>
          <Button
            size="sm"
            onClick={() => setShowNoteForm((v) => !v)}
            className="bg-[#E63946] hover:bg-[#d62839] text-white cursor-pointer"
          >
            <Icons.add className="w-4 h-4 mr-1.5" />
            {showNoteForm ? 'Cerrar Nota' : 'Nueva Anotación'}
          </Button>
        </div>
      </div>

      {/* Formulario rápido para agregar entrada manual a la Bitácora */}
      {showNoteForm && (
        <form
          onSubmit={handleSaveNote}
          className="rounded-2xl border border-[#E63946]/40 bg-card p-4 sm:p-5 space-y-4 shadow-sm animate-in fade-in duration-150"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">
              Registrar nueva entrada en la Bitácora
            </h2>
            <span className="text-[11px] text-muted-foreground">
              Quedará guardada con fecha y hora actual
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Título o actividad realizada *
              </label>
              <Input
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Ej: Revisión de stock con proveedor Wilson / Cambio de precios de bazar"
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Sección
              </label>
              <select
                value={noteSection}
                onChange={(e) => setNoteSection(e.target.value as SectionType)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="manual_note">Nota Manual</option>
                <option value="access_auth">Accesos / Sesiones</option>
                <option value="scraping_stock">Scraping & Stock</option>
                <option value="products_prices">Productos y Precios</option>
                <option value="images_banners">Imágenes y Banners</option>
                <option value="store_config">Configuración</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Observación / Detalle (opcional)
              </label>
              <textarea
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                rows={2}
                placeholder="Escribe cualquier comentario, acuerdo, SKU revisado o pendiente..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Responsable
              </label>
              <Input
                value={noteActor}
                onChange={(e) => setNoteActor(e.target.value)}
                placeholder="Tu nombre"
                className="text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowNoteForm(false)}
              className="cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSavingNote}
              className="bg-[#E63946] hover:bg-[#d62839] text-white cursor-pointer"
            >
              {isSavingNote ? 'Guardando...' : 'Guardar en Bitácora'}
            </Button>
          </div>
        </form>
      )}

      {/* Filtros por Sección + Buscador */}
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
            placeholder="Buscar en la bitácora..."
            className="text-xs h-9"
          />
        </div>
      </div>

      {/* Línea de Tiempo de la Bitácora agrupada por Día */}
      {isLoading ? (
        <div className="rounded-2xl border border-border/80 bg-card p-10 text-center text-xs text-muted-foreground">
          Cargando bitácora...
        </div>
      ) : groupedByDay.length === 0 ? (
        <div className="rounded-2xl border border-border/80 bg-card p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-foreground">
            La bitácora aún no tiene entradas en esta sección
          </p>
          <p className="text-xs text-muted-foreground">
            Puedes registrar una nota manual con el botón &quot;Nueva Anotación&quot;, y cualquier cambio que hagas en la tienda también se anotará aquí automáticamente.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDay.map((group) => (
            <div key={group.dayLabel} className="space-y-3">
              {/* Encabezado de Fecha */}
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 rounded-full bg-muted border border-border text-xs font-bold capitalize text-foreground">
                  {group.dayLabel}
                </span>
                <div className="h-px flex-1 bg-border/60" />
              </div>

              {/* Entradas del Día con Línea Vertical */}
              <div className="relative pl-5 sm:pl-6 space-y-3 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-border/80">
                {group.items.map((log) => {
                  const badge = SECTION_BADGE[log.section] || {
                    label: log.section,
                    cls: 'bg-muted text-muted-foreground border-border',
                    dot: 'bg-muted-foreground'
                  };
                  const timeStr = new Date(log.created_at).toLocaleTimeString('es-AR', {
                    hour: '2-digit',
                    minute: '2-digit'
                  });
                  const isExpanded = expandedId === log.id;
                  const hasNoteText = typeof log.details?.nota === 'string' && log.details.nota.trim().length > 0;
                  const hasOtherDetails =
                    log.details &&
                    Object.keys(log.details).some((k) => k !== 'nota');

                  return (
                    <div
                      key={log.id}
                      className="relative rounded-2xl border border-border/80 bg-card p-4 hover:border-border transition-colors shadow-xs"
                    >
                      {/* Punto en la línea de tiempo */}
                      <span
                        className={`absolute -left-[18px] sm:-left-[22px] top-5 w-2.5 h-2.5 rounded-full ring-4 ring-background ${badge.dot}`}
                      />

                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono font-bold text-foreground">
                              {timeStr}
                            </span>
                            <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              por <strong className="text-foreground/85">{log.actor}</strong>
                            </span>
                          </div>

                          <p className="text-sm font-semibold text-foreground">{log.title}</p>

                          {hasNoteText && (
                            <p className="text-xs text-muted-foreground leading-relaxed bg-muted/30 rounded-lg p-2.5 border border-border/40">
                              {log.details.nota}
                            </p>
                          )}
                        </div>

                        {hasOtherDetails && (
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : log.id)}
                            className="text-xs font-semibold text-[#E63946] hover:underline self-start shrink-0 cursor-pointer"
                          >
                            {isExpanded ? 'Ocultar datos' : 'Ver datos técnicos'}
                          </button>
                        )}
                      </div>

                      {isExpanded && hasOtherDetails && (
                        <pre className="mt-3 p-3 rounded-xl bg-muted/50 border border-border/60 text-[11px] font-mono overflow-x-auto text-foreground/90">
                          {JSON.stringify(log.details, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
