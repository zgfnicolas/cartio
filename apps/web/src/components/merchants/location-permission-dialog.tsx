'use client';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const DEFAULT_DESCRIPTION =
  'La usamos solo para ordenar los comercios por cercanía, mostrarte la distancia y ayudar al asistente de IA. Se redondea a unos 100 metros, no se guarda ni aparece en la URL.';

export type LocationPermissionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  description?: string;
};

export function LocationPermissionDialog({
  open,
  onOpenChange,
  onConfirm,
  description = DEFAULT_DESCRIPTION,
}: LocationPermissionDialogProps) {
  const handleConfirm = () => {
    onOpenChange(false);
    onConfirm();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Usar tu ubicación aproximada</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Ahora no
          </Button>
          <Button variant="default" onClick={handleConfirm}>
            Activar ubicación
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
