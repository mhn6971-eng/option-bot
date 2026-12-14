import type { ReactNode } from 'react';
import type { LucideIcon } from './icons';
export interface Metric {
  title: string;
  icon: LucideIcon;
  color: string;
  value: ReactNode;
}
export function Summary({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="summary-grid">
      {metrics.map(({ title, icon: Icon, color, value }) => (
        <div key={title} className="panel summary-cell">
          <span className={`stat-icon ${color}`}>
            <Icon size={20} />
          </span>
          <div>
            <span>{title}</span>
            <strong>{value}</strong>
          </div>
        </div>
      ))}
    </div>
  );
}
