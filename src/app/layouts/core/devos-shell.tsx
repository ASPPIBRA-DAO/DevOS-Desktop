import './devos-shell.css';
import './devos-layout-vars.css';

import type { ReactNode, ComponentPropsWithoutRef } from 'react';

import { layoutClasses } from './classes';

// ----------------------------------------------------------------------

export type DevOSShellProps = ComponentPropsWithoutRef<'div'> & {
  headerSection?: ReactNode;
  sidebarSection?: ReactNode;
  mobileDrawerSection?: ReactNode;
  footerSection?: ReactNode;
  isSidebarMini?: boolean;
  children?: ReactNode;
};

export function DevOSShell({
  headerSection,
  sidebarSection,
  mobileDrawerSection,
  footerSection,
  isSidebarMini = false,
  children,
  className,
  ...other
}: DevOSShellProps) {
  const rootClassName = [
    'devos-shell',
    layoutClasses.root,
    sidebarSection ? 'devos-shell--with-sidebar' : '',
    isSidebarMini ? 'devos-shell--mini' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const columnClassName = ['devos-shell__column', layoutClasses.sidebarContainer].join(' ');
  const mainClassName = ['devos-shell__main', layoutClasses.main].join(' ');

  return (
    <div id="root__layout" className={rootClassName} {...other}>
      {sidebarSection}

      <div className={columnClassName}>
        {headerSection}
        {mobileDrawerSection}

        <main className={mainClassName}>
          <div className="devos-shell__container">{children}</div>
        </main>

        {footerSection}
      </div>
    </div>
  );
}
