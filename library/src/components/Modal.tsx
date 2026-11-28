import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { cx, radiusClass, typeClass } from '../classes';
import { useControllable } from '../hooks';
import type { ModalSize, Radius } from '../types';
import { useConfig } from '../runtime';
import { useSlotClass } from '../slot-classes';
import { LayerRootProvider } from '../floating';

/** Props shared by {@link Dialog} and {@link Drawer}. */
export interface ModalProps {
  /** Heading of the dialog. Also its accessible name. */
  title: ReactNode;
  /** Supporting text below the title. Also its accessible description. */
  description?: ReactNode;
  /** Body content. Scrolls when it doesn't fit. */
  children?: ReactNode;
  /** Actions shown at the bottom, e.g. Cancel and Confirm buttons. */
  footer?: ReactNode;
  /** An element that opens the dialog when clicked, e.g. a {@link Button}. Optional when controlled. */
  trigger?: ReactElement<{ onClick?: (event: MouseEvent) => void }>;
  /** Controlled open state. */
  open?: boolean;
  /**
   * Initial open state when uncontrolled.
   * @default false
   */
  defaultOpen?: boolean;
  /** Called when the dialog opens or closes, including by Esc, the close button or a backdrop click. */
  onOpenChange?: (open: boolean) => void;
  /**
   * Closes when a pointer press and release both occur on the backdrop.
   * @default true
   */
  closeOnBackdrop?: boolean;
  /**
   * Width, from the `modalSizes` config. Height follows the content, up to the viewport.
   * @default config.defaults.modalSize (Drawer: its component default, `sm` in the library defaults)
   */
  size?: ModalSize;
  /** Accessible name of the close button. @default config.labels.close */
  closeLabel?: string;
}

const openModals: HTMLDialogElement[] = [];

function syncBackdrops() {
  openModals.forEach((dialog, i) => dialog.toggleAttribute('data-yarcl-covered', i < openModals.length - 1));
}

function removeOpenModal(dialog: HTMLDialogElement) {
  const index = openModals.indexOf(dialog);
  if (index === -1) return;
  openModals.splice(index, 1);
  dialog.removeAttribute('data-yarcl-covered');
  syncBackdrops();
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function useModalDialog(open: boolean, setOpen: (open: boolean) => void, closeOnBackdrop = true) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdropPointer = useRef<{ id: number; released: boolean } | null>(null);

  useEffect(() => {
    backdropPointer.current = null;
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      openModals.push(dialog);
      syncBackdrops();
    } else if (!open) {
      if (dialog.open) dialog.close();
      removeOpenModal(dialog);
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handlePointerDown = (event: PointerEvent) => {
      backdropPointer.current = event.button === 0 && event.target === dialog
        ? { id: event.pointerId, released: false }
        : null;
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (backdropPointer.current?.id === event.pointerId) {
        backdropPointer.current.released = event.target === dialog &&
          dialog.ownerDocument.elementFromPoint(event.clientX, event.clientY) === dialog;
      }
    };
    const handlePointerCancel = () => { backdropPointer.current = null; };
    let composing = false;
    let composingEscape = false;
    let compositionTimer: ReturnType<typeof setTimeout> | undefined;
    const handleCompositionStart = (event: CompositionEvent) => {
      if (!(event.target instanceof Element) || event.target.closest('dialog') !== dialog) return;
      clearTimeout(compositionTimer);
      composing = true;
    };
    const handleCompositionEnd = (event: CompositionEvent) => {
      if (!(event.target instanceof Element) || event.target.closest('dialog') !== dialog) return;
      clearTimeout(compositionTimer);
      compositionTimer = setTimeout(() => { composing = false; composingEscape = false; }, 5);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !(event.target instanceof Element) || event.target.closest('dialog') !== dialog) return;
      composingEscape = composing || event.isComposing;
      if (composingEscape) return;
      const panels = [...dialog.querySelectorAll('.yarcl-floating')];
      if (panels.some((panel) => panel.closest('dialog') === dialog && panel.getClientRects().length > 0)) event.preventDefault();
    };
    const handleCancel = (event: Event) => {
      if (event.target !== dialog) return;
      if (composing || composingEscape) event.preventDefault();
      composingEscape = false;
    };
    dialog.addEventListener('pointerdown', handlePointerDown, true);
    dialog.addEventListener('pointerup', handlePointerUp, true);
    dialog.addEventListener('pointercancel', handlePointerCancel, true);
    dialog.addEventListener('keydown', handleKeyDown, true);
    dialog.addEventListener('compositionstart', handleCompositionStart, true);
    dialog.addEventListener('compositionend', handleCompositionEnd, true);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown, true);
      dialog.removeEventListener('pointerup', handlePointerUp, true);
      dialog.removeEventListener('pointercancel', handlePointerCancel, true);
      dialog.removeEventListener('keydown', handleKeyDown, true);
      dialog.removeEventListener('compositionstart', handleCompositionStart, true);
      dialog.removeEventListener('compositionend', handleCompositionEnd, true);
      dialog.removeEventListener('cancel', handleCancel);
      clearTimeout(compositionTimer);
      removeOpenModal(dialog);
    };
  }, []);

  return {
    ref,
    onClose(event: SyntheticEvent<HTMLDialogElement>) {
      if (event.target === event.currentTarget && open) setOpen(false);
    },
    onClick(event: MouseEvent<HTMLDialogElement>) {
      const releasedOnBackdrop = backdropPointer.current?.released;
      backdropPointer.current = null;
      if (closeOnBackdrop && releasedOnBackdrop && event.target === event.currentTarget) setOpen(false);
    },
  };
}

export function Modal({
  title,
  description,
  children,
  footer,
  trigger,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  closeOnBackdrop = true,
  closeLabel,
  size,
  className,
  radius,
  slotComponent,
  slotRadiusOverride,
  keepMounted = false,
  id,
}: ModalProps & { className: string; radius?: Radius; slotComponent: 'Dialog' | 'Drawer'; slotRadiusOverride?: Radius; keepMounted?: boolean; id?: string }) {
  const config = useConfig();
  const rootSlot = useSlotClass(slotComponent, 'root', { radius: slotRadiusOverride });
  const headerSlot = useSlotClass(slotComponent, 'header');
  const bodySlot = useSlotClass(slotComponent, 'body');
  const footerSlot = useSlotClass(slotComponent, 'footer');
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const dialogProps = useModalDialog(open, setOpen, closeOnBackdrop);
  const dialogRef = dialogProps.ref;
  const [layerRoot, setLayerRoot] = useState<HTMLDialogElement | null>(null);
  const setDialog = useCallback((element: HTMLDialogElement | null) => {
    dialogRef.current = element;
    setLayerRoot(element);
  }, [dialogRef]);
  const titleId = useId();
  const descriptionId = useId();

  return (
    <>
      {trigger &&
        cloneElement(trigger, {
          onClick(event: MouseEvent) {
            trigger.props.onClick?.(event);
            setOpen(true);
          },
        })}
      <dialog
        {...dialogProps}
        ref={setDialog}
        id={id}
        data-part="root"
        className={cx('yarcl-modal', rootSlot, `yarcl-modal-size-${size ?? config.defaults.modalSize}`, radiusClass(radius), className)}
        aria-labelledby={titleId}
        aria-describedby={description != null ? descriptionId : undefined}
      >
        {(open || keepMounted) && (
          <LayerRootProvider value={layerRoot}>
            <div className="yarcl-modal-content">
              <div data-part="header" className={cx('yarcl-modal-header', headerSlot)}>
                <div className="yarcl-modal-heading">
                  <h2 id={titleId} className={cx('yarcl-modal-title', typeClass(config.typography.headings.h2))}>
                    {title}
                  </h2>
                  {description != null && (
                    <p id={descriptionId} className="yarcl-modal-description">
                      {description}
                    </p>
                  )}
                </div>
                <button type="button" className="yarcl-modal-close" aria-label={closeLabel ?? config.labels.close} onClick={() => setOpen(false)}>
                  <CloseIcon />
                </button>
              </div>
              {children != null && <div data-part="body" className={cx('yarcl-modal-body', bodySlot)}>{children}</div>}
              {footer != null && <div data-part="footer" className={cx('yarcl-modal-footer', footerSlot)}>{footer}</div>}
            </div>
          </LayerRootProvider>
        )}
      </dialog>
    </>
  );
}
