import { useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ActivityIndicator, View } from 'react-native';
import { Link } from 'expo-router';
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Check, Info, TriangleAlert, X } from './icons';
import type { LucideIcon } from './icons';
import { Coin } from './Coin';
import { assets, assetNames, assetSymbols } from '../domain/types';
import type { Asset, OptionKind } from '../domain/types';
import { num, price, tone } from '../utils/format';

export type Path =
  | '/'
  | '/iran'
  | '/market'
  | '/opportunities'
  | '/expert'
  | '/strategies'
  | '/signals'
  | '/positions'
  | '/orders'
  | '/risk'
  | '/reports'
  | '/settings';
export function NavLink({
  to,
  children,
  className,
  title,
  onClick,
  current,
}: {
  to: Path;
  children: ReactNode;
  className?: string;
  title?: string;
  onClick?: () => void;
  current?: boolean;
}) {
  return (
    <Link href={to} asChild onPress={onClick}>
      <a title={title} className={className} aria-current={current ? 'page' : undefined}>
        {children}
      </a>
    </Link>
  );
}
export function IconButton({
  icon: Icon,
  label,
  className = '',
  size = 19,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; size?: number }) {
  return (
    <button type="button" className={'icon-button ' + className} title={label} aria-label={label} {...rest}>
      <Icon size={size} />
    </button>
  );
}
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
  className = '',
}: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  const el = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  const id = useId();
  useEffect(() => {
    setMounted(true);
  }, []);
  useEffect(() => {
    const d = el.current;
    if (!mounted || !d) return;
    d.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      d.close();
      document.body.style.overflow = old;
    };
  }, [mounted]);
  return mounted
    ? createPortal(
        <dialog
          dir="rtl"
          className={`modal ${wide ? 'wide' : ''} ${className}`}
          ref={el}
          aria-labelledby={id}
          onCancel={e => {
            e.preventDefault();
            onClose();
          }}
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div className="modal-content">
            <div className="modal-head">
              <div>
                <h2 id={id}>{title}</h2>
                {subtitle && <div className="muted small">{subtitle}</div>}
              </div>
              <IconButton icon={X} label="بستن" onClick={onClose} />
            </div>
            <div className="modal-body">{children}</div>
          </div>
        </dialog>,
        document.body,
      )
    : null;
}
export function Change({ value, chip = false }: { value: number | null; chip?: boolean }) {
  if (value == null) return <span className="muted">—</span>;
  return (
    <bdi className={`change ${chip ? 'chip' : ''} ${tone(value)}`} dir="ltr">
      {value !== 0 && (value > 0 ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />)}
      {num(Math.abs(value), 2, 2)}%
    </bdi>
  );
}
export function Money({
  value,
  signed = false,
  suffix = false,
}: {
  value: number | null;
  signed?: boolean;
  suffix?: boolean;
}) {
  return (
    <bdi dir="ltr" className={`tabular ${signed ? tone(value) : ''}`}>
      {signed && value !== null && value > 0 ? '+' : ''}
      {price(value)}
      {suffix && value !== null && <span className="unit"> ریال</span>}
    </bdi>
  );
}
export function Loading({ text }: { text: string }) {
  return (
    <View
      accessibilityRole="progressbar"
      style={{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        gap: 10,
      }}
    >
      <ActivityIndicator size="small" color="#0f766e" />
      <span className="muted small">{text}</span>
    </View>
  );
}
export function Kind({ kind }: { kind: OptionKind }) {
  return (
    <span className={`kind ${kind}`} dir="ltr">
      {kind === 'call' ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}
      {kind === 'call' ? 'Call' : 'Put'}
    </span>
  );
}
export function AssetPicker({ value, onSelect }: { value: Asset; onSelect: (a: Asset) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function away(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <div
      className="asset-picker"
      ref={ref}
      onKeyDown={e => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <button
        className="row"
        onClick={() => setOpen(!open)}
        aria-label={`انتخاب دارایی: ${assetNames[value]}`}
        aria-expanded={open}
      >
        <Coin asset={value} size={32} />
        <strong>{assetNames[value]}</strong>
        <bdi>{assetSymbols[value]} / ریال</bdi>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="drop-menu">
          {assets.map(a => (
            <button
              key={a}
              className="row"
              onClick={() => {
                setOpen(false);
                onSelect(a);
              }}
            >
              <Coin asset={a} size={25} />
              {assetNames[a]}
              <bdi>{assetSymbols[a]}</bdi>
              {a === value && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function Empty({
  icon: Icon,
  title,
  desc,
  children,
}: {
  icon: LucideIcon;
  title: string;
  desc?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={29} />
      </span>
      <h3>{title}</h3>
      {desc && <p>{desc}</p>}
      {children}
    </div>
  );
}
export function Hint({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  const Icon = warning ? TriangleAlert : Info;
  return (
    <div className={`hint ${warning ? 'warn' : ''}`} role={warning ? 'alert' : 'note'}>
      <Icon size={17} />
      <div>{children}</div>
    </div>
  );
}
export function SectionHead({
  title,
  caption,
  children,
}: {
  title: string;
  caption?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="section-head">
      <div>
        <h2>{title}</h2>
        {caption && <p>{caption}</p>}
      </div>
      {children}
    </div>
  );
}
export function Field({
  label,
  helper,
  children,
}: {
  label: string;
  helper?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {helper && <small>{helper}</small>}
    </label>
  );
}
export function NumberField({
  label,
  value,
  onChange,
  helper,
  disabled = false,
  unit,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  helper?: ReactNode;
  disabled?: boolean;
  unit?: string;
}) {
  return (
    <Field label={label} helper={helper}>
      <span className="number-input">
        <input
          type="text"
          inputMode="decimal"
          aria-label={label}
          dir="ltr"
          autoComplete="off"
          value={value}
          disabled={disabled}
          onChange={e => onChange(e.target.value)}
        />
        {unit && <span>{unit}</span>}
      </span>
    </Field>
  );
}
export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="toggle"
      disabled={disabled}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
export function Pairs({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="pairs">
      {items.map(([title, value], i) => (
        <div key={i}>
          <dt>{title}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
}) {
  if (total <= 1) return null;
  return (
    <div className="pager">
      <button className="button outline compact" disabled={page === 1} onClick={() => onChange(page - 1)}>
        قبلی
      </button>
      <span>
        صفحهٔ {page.toLocaleString('fa')} از {total.toLocaleString('fa')}
      </span>
      <button className="button outline compact" disabled={page === total} onClick={() => onChange(page + 1)}>
        بعدی
      </button>
    </div>
  );
}
