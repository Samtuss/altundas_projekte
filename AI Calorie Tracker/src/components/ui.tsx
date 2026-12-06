import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtN } from '../lib/nutrients';

export function Ring({ value, target, size = 148, stroke = 12 }: { value: number; target: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = target > 0 ? Math.min(1, value / target) : 0;
  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--s3)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * pct} ${c}`}
        style={{ transition: 'stroke-dasharray 0.5s ease' }}
      />
    </svg>
  );
}

export function Bar({ value, target, over, thin }: { value: number; target: number; over?: boolean; thin?: boolean }) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div className={`bar ${over ? 'over' : ''} ${thin ? 'thin' : ''}`}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  accent,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  accent?: boolean;
}) {
  return (
    <div className={`seg ${accent ? 'accent' : ''}`} role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Number input that keeps a local text value so typing "1." or "" does not fight the parent state. */
export function NumInput({
  value,
  onChange,
  decimals = 1,
  ...rest
}: { value: number; onChange: (v: number) => void; decimals?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [text, setText] = useState(() => fmtPlain(value, decimals));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmtPlain(value, decimals));
  }, [value, decimals]);
  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      value={text}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onBlur={() => {
        focused.current = false;
        setText(fmtPlain(value, decimals));
      }}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value.replace(',', '.'));
        onChange(Number.isFinite(v) && v >= 0 ? v : 0);
      }}
    />
  );
}

function fmtPlain(v: number, decimals: number) {
  if (!v) return '0';
  const f = 10 ** decimals;
  return String(Math.round(v * f) / f);
}

export const MULTIPLIERS = [0.5, 1, 1.5, 2];

export function MultiplierPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const custom = !MULTIPLIERS.includes(value);
  return (
    <div className="mult">
      {MULTIPLIERS.map((m) => (
        <button key={m} type="button" className={value === m ? 'on' : ''} onClick={() => onChange(m)}>
          {m}×
        </button>
      ))}
      <NumInput
        aria-label="Custom multiplier"
        className={custom ? 'on' : ''}
        value={value}
        decimals={2}
        onChange={(v) => onChange(v > 0 ? v : 1)}
        style={custom ? { borderColor: 'var(--accent)' } : undefined}
      />
    </div>
  );
}

export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

export function Metric({ label, value, target, unit, limit, decimals = 0 }: { label: string; value: number; target: number; unit: string; limit?: boolean; decimals?: number }) {
  const over = value > target && target > 0;
  const remaining = target - value;
  return (
    <div className="metric">
      <div className="top">
        <span className="muted small">{label}</span>
        <span className="tnum small">
          <span className={`val ${over ? 'red' : ''}`}>{fmtN(value, decimals)}</span>
          <span className="dim"> / {fmtN(target, decimals)} {unit}</span>
        </span>
      </div>
      <Bar value={value} target={target} over={over} />
      <span className={`sub tnum ${over ? 'red' : ''}`}>
        {over ? `${fmtN(-remaining, decimals)} ${unit} over${limit ? ' limit' : ''}` : `${fmtN(remaining, decimals)} ${unit} ${limit ? 'below limit' : 'left'}`}
      </span>
    </div>
  );
}

// ---------- toast ----------

interface ToastMsg {
  id: number;
  text: string;
  error?: boolean;
  action?: { label: string; run: () => void };
}
const ToastCtx = createContext<(t: Omit<ToastMsg, 'id'>) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<number>(undefined);
  const show = useCallback((t: Omit<ToastMsg, 'id'>) => {
    window.clearTimeout(timer.current);
    setMsg({ ...t, id: Date.now() });
    timer.current = window.setTimeout(() => setMsg(null), t.action ? 5000 : 2600);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className={`toast ${msg.error ? 'error' : ''}`} key={msg.id} role="status">
          <span>{msg.text}</span>
          {msg.action && (
            <button
              className="btn sm ghost"
              style={{ color: 'var(--accent-hi)' }}
              onClick={() => {
                msg.action!.run();
                setMsg(null);
              }}
            >
              {msg.action.label}
            </button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
