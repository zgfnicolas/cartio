'use client';

import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useState } from 'react';
import { FormAlert } from '@/components/auth/form-alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import {
  exportFullReportJson,
  exportFullWorkbookXlsx,
  exportSectionFile,
  fetchFullAnalyticsReport,
  printAnalyticsReport,
  type ExportSection,
  type FullAnalyticsReport,
} from '@/lib/owner/analytics-export';
import type { AnalyticsFilterState, AnalyticsTab } from '@/lib/owner/analytics-filters';

const EXPORT_SECTION_LABELS: Record<ExportSection, string> = {
  overview: 'Resumen, serie temporal y OKRs',
  operations: 'Horarios 7×24 y operación de caja',
  customers: 'Clientes anónimos y retención',
  loyalty: 'Sellos y ranking de recompensas',
  diagnosis: 'Diagnóstico de reseñas y platos',
};

function defaultSectionForTab(tab: AnalyticsTab): ExportSection {
  return tab === 'visits' ? 'overview' : tab;
}

export function AnalyticsExportMenu({
  merchantId,
  filters,
  activeTab,
  onPreparePrintReport,
}: {
  merchantId: string;
  filters: AnalyticsFilterState;
  activeTab: AnalyticsTab;
  onPreparePrintReport?: ((report: FullAnalyticsReport) => void) | undefined;
}) {
  const client = useSessionApiClient();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<ExportSection>(() => defaultSectionForTab(activeTab));
  const [busyAction, setBusyAction] = useState<
    'xlsx' | 'json-full' | 'csv' | 'json' | 'print' | null
  >(null);
  const [error, setError] = useState<Error | null>(null);

  function openDialog() {
    setSection(defaultSectionForTab(activeTab));
    setError(null);
    setOpen(true);
  }

  async function runExport(kind: 'xlsx' | 'json-full' | 'csv' | 'json') {
    setBusyAction(kind);
    setError(null);
    try {
      if (kind === 'xlsx') {
        await exportFullWorkbookXlsx(client, merchantId, filters);
      } else if (kind === 'json-full') {
        await exportFullReportJson(client, merchantId, filters);
      } else {
        await exportSectionFile(client, merchantId, filters, section, kind);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error('No pudimos generar el informe'));
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePrint() {
    if (!onPreparePrintReport) {
      setOpen(false);
      window.requestAnimationFrame(() => {
        printAnalyticsReport();
      });
      return;
    }

    setBusyAction('print');
    setError(null);
    try {
      const report = await fetchFullAnalyticsReport(client, merchantId, filters);
      setOpen(false);
      onPreparePrintReport(report);
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error('No pudimos preparar la impresión'));
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={openDialog} className="no-print">
        <Download aria-hidden="true" />
        Exportar informe
      </Button>

      {open && (
        <Dialog open onOpenChange={(next) => !next && setOpen(false)}>
          <DialogContent className="max-w-140">
            <DialogHeader>
              <DialogTitle>Exportar informe del comercio</DialogTitle>
              <DialogDescription>
                Descargá los datos filtrados en planilla, formato estructurado o PDF imprimible.
              </DialogDescription>
            </DialogHeader>

            <FormAlert error={error} />

            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2 rounded-sm border-2 border-ink bg-sunken p-3">
                <p className="text-sm font-semibold">Informe completo (Excel o JSON)</p>
                <p className="text-xs text-ink-muted">
                  Descargá las 5 secciones completas con los filtros actuales: 6 hojas en Excel
                  (.xlsx) o un único archivo JSON.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="blue"
                    loading={busyAction === 'xlsx'}
                    disabled={busyAction !== null && busyAction !== 'xlsx'}
                    onClick={() => void runExport('xlsx')}
                  >
                    <FileSpreadsheet aria-hidden="true" />
                    Descargar Excel (.xlsx)
                  </Button>
                  <Button
                    variant="secondary"
                    loading={busyAction === 'json-full'}
                    disabled={busyAction !== null && busyAction !== 'json-full'}
                    onClick={() => void runExport('json-full')}
                  >
                    <FileText aria-hidden="true" />
                    Descargar JSON completo (.json)
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-sm border-2 border-ink bg-paper p-3">
                <Label htmlFor="export-section-select">Por sección (CSV o JSON)</Label>
                <select
                  id="export-section-select"
                  value={section}
                  onChange={(e) => setSection(e.target.value as ExportSection)}
                  className="min-h-11 w-full rounded-sm border-2 border-ink bg-paper px-3 text-base"
                >
                  {(Object.keys(EXPORT_SECTION_LABELS) as ExportSection[]).map((key) => (
                    <option key={key} value={key}>
                      {EXPORT_SECTION_LABELS[key]}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    loading={busyAction === 'csv'}
                    disabled={busyAction !== null && busyAction !== 'csv'}
                    onClick={() => void runExport('csv')}
                  >
                    <FileText aria-hidden="true" />
                    Descargar CSV
                  </Button>
                  <Button
                    variant="secondary"
                    loading={busyAction === 'json'}
                    disabled={busyAction !== null && busyAction !== 'json'}
                    onClick={() => void runExport('json')}
                  >
                    <FileText aria-hidden="true" />
                    Descargar JSON
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-sm border-2 border-ink bg-paper p-3">
                <p className="text-sm font-semibold">Imprimir o guardar como PDF</p>
                <p className="text-xs text-ink-muted">
                  Prepara el informe completo con las 5 secciones, encabezados y todos los gráficos
                  SVG listo para guardar como PDF.
                </p>
                <Button
                  variant="secondary"
                  loading={busyAction === 'print'}
                  disabled={busyAction !== null && busyAction !== 'print'}
                  onClick={() => void handlePrint()}
                >
                  <Printer aria-hidden="true" />
                  Imprimir / Guardar PDF
                </Button>
              </div>

              <p className="text-xs text-ink-muted">
                Privacidad: las descargas no incluyen nombres reales, emails ni identificadores
                personales de clientes.
              </p>
            </div>

            <DialogFooter>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cerrar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
