import type { ReactNode } from 'react';
import type { IconComponent } from '../ui/icon';

/**
 * One titled card on My profile: a tinted icon tile, a heading and a one-line
 * subtitle above the body. A real `<section>` named by its heading, so each
 * card is a landmark a screen-reader user can jump between.
 */
export function ProfileSection({
  id,
  icon: Glyph,
  title,
  subtitle,
  action,
  children,
}: Readonly<{
  id: string;
  icon: IconComponent;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}>) {
  const headingId = `${id}-heading`;
  return (
    <section className="tp-profile-section" aria-labelledby={headingId}>
      <header className="tp-profile-section-head">
        <span className="tp-profile-section-icon">
          <Glyph aria-hidden className="text-[20px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </header>
      <div className="tp-profile-section-body">{children}</div>
    </section>
  );
}
