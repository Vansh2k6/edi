import type { ReactNode } from 'react';
import './card.css';

export function Card({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className ?? ''}`}>
      {title && <h3 className="card-title">{title}</h3>}
      {children}
    </section>
  );
}

export default Card;
