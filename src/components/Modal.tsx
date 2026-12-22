import type { ReactNode } from 'react';
import { Icon } from './Icon';

interface Props {
  title?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Fill the whole screen (used for check-in). */
  full?: boolean;
}

export function Modal({ title, onClose, children, wide, full }: Props) {
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${full ? 'modal-full' : ''}`} role="dialog" aria-modal="true">
        {(title || onClose) && (
          <header className="modal-head">
            <h2>{title}</h2>
            {onClose && (
              <button className="btn btn-ghost" onClick={onClose} aria-label="Close">
                <Icon name="close" /> Close
              </button>
            )}
          </header>
        )}
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
