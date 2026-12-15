import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { fmtN } from '../lib/nutrients';
import type { Confidence as Conf } from '../lib/db';

/**
 * Protein dial, drawn like the face of a kitchen scale: graduated ticks fill up
 * in the accent as protein comes in. Every 5th tick (10 %) is a major tick.
 */
export function Dial({ value, target, ticks = 60 }: { value: number; target: number; ticks?: number }) {
  const pct = target > 0 ? value / target : 0;
  const c = 100;
  const lines = Array.from({ length: ticks }, (_, i) => {
    const major = i % 6 === 0;
    const a = (i / ticks) * Math.PI * 2 - Math.PI / 2;
    const r1 = major ? 78 : 82;
    const r2 = 94;
    return {
      major,
      on: (i + 0.5) / ticks <= pct,
      x1: c + Math.cos(a) * r1,
      y1: c + Math.sin(a) * r1,
      x2: c + Math.cos(a) * r2,
      y2: c + Math.sin(a) * r2,
    };
  });
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={`${Math.round(pct * 100)}% of protein target`}>
      {lines.map((l, i) => (
        <line
          key={i}
          className={`tick ${l.major ? 'major' : ''} ${l.on ? 'on' : ''}`}
          x1={l.x1}
          y1={l.y1}
          x2={l.x2}
          y2={l.y2}
          strokeWidth={l.major ? 2.5 : 2}
          strokeLinecap="round"
          style={{ transitionDelay: `${Math.min(i, 40) * 8}ms` }}
        />
      ))}
      {/* target mark at 12 o'clock */}
      <line className="needle" x1={100} y1={0.5} x2={100} y2={4} strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}

/**
 * Progress bar with a target tick (the app's signature detail).
 * The bar's scale leaves room past the target, so overshoot is visible.
 */
export function Bar({
  value,
  target,
  tone = 'mid',
  warnOver,
  thin,
}: {
  value: number;
  target: number;
  tone?: 'mid' | 'hi' | 'accent';
  warnOver?: boolean;
  thin?: boolean;
}) {
  const scale = Math.max(target * 1.12, value) || 1;
  const base = (Math.min(value, target) / scale) * 100;
  const over = value > target ? ((value - target) / scale) * 100 : 0;
  const tick = (target / scale) * 100;
  return (
    <div className={`bar ${tone} ${thin ? 'thin' : ''}`}>
      <i style={{ width: `${warnOver ? base : base + over}%` }} />
      {warnOver && over > 0 && <i className="over" style={{ left: `${base}%`, width: `${over}%` }} />}
      {target > 0 && <em style={{ left: `${tick}%` }} />}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  accent,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  accent?: boolean;
  label: string;
}) {
  return (
    <div className={`seg ${accent ? 'accent' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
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
  blankZero,
  ...rest
}: { value: number; onChange: (v: number) => void; decimals?: number; blankZero?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const show = (v: number) => (blankZero && !v ? '' : fmtPlain(v, decimals));
  const [text, setText] = useState(() => show(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals, blankZero]);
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
        setText(show(value));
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
    <div className="mult" role="group" aria-label="Portion multiplier">
      {MULTIPLIERS.map((m) => (
        <button key={m} type="button" className={value === m ? 'on' : ''} onClick={() => onChange(m)}>
          {m}×
        </button>
      ))}
      <NumInput
        aria-label="Custom multiplier"
        placeholder="×"
        value={custom ? value : 0}
        blankZero
        decimals={2}
        onChange={(v) => v > 0 && onChange(v)}
        style={custom ? { borderColor: 'var(--accent)' } : undefined}
      />
    </div>
  );
}

export function ConfidenceMark({ level }: { level: Conf }) {
  const n = level === 'high' ? 3 : level === 'medium' ? 2 : 1;
  return (
    <span className="confidence" title="Claude's confidence in this estimate">
      <i aria-hidden>
        {[1, 2, 3].map((k) => (
          <b key={k} className={k <= n ? 'on' : ''} />
        ))}
      </i>
      {level} confidence
    </span>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Modal sheet: moves focus in, keeps Tab inside, Esc closes, focus returns to the opener. */
export function Sheet({ onClose, title, children }: { onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const node = ref.current!;
    node.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === node)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    node.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      node.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <button className="icon-btn sheet-close" onClick={onClose} aria-label="Close">
          <X size={18} strokeWidth={1.5} />
        </button>
        {children}
      </div>
    </div>
  );
}

export function Metric({
  label,
  value,
  target,
  unit,
  limit,
  decimals = 0,
}: {
  label: string;
  value: number;
  target: number;
  unit: string;
  limit?: boolean;
  decimals?: number;
}) {
  const over = value > target && target > 0;
  const diff = Math.abs(target - value);
  return (
    <div className="metric">
      <div className="top">
        <span>
          <span className="muted">{label}</span>
        </span>
        <span>
          <b className={over && limit ? 'red' : ''}>{fmtN(value, decimals)}</b>
          <span className="of"> / {fmtN(target, decimals)} {unit}</span>
        </span>
      </div>
      <Bar value={value} target={target} warnOver={limit} />
      <span className={`sub ${over && limit ? 'red' : ''}`}>
        {over ? `${fmtN(diff, decimals)} ${unit} over${limit ? ' limit' : ' target'}` : `${fmtN(diff, decimals)} ${unit} left`}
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
        <div className={`toast ${msg.error ? 'error' : ''}`} key={msg.id} role={msg.error ? 'alert' : 'status'}>
          <span>{msg.text}</span>
          {msg.action ? (
            <button
              className="btn sm ghost"
              style={{ color: 'var(--accent-ink)' }}
              onClick={() => {
                msg.action!.run();
                setMsg(null);
              }}
            >
              {msg.action.label}
            </button>
          ) : (
            <span style={{ width: 8 }} />
          )}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
