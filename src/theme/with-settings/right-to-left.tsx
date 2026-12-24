import type { Direction } from '@mui/material/styles';

import { useEffect } from 'react';
import createCache from '@emotion/cache';
import { CacheProvider } from '@emotion/react';

import rtlPlugin from '@mui/stylis-plugin-rtl';

// ----------------------------------------------------------------------

type RtlProps = {
  direction: Direction;
  children: React.ReactNode;
};

let rtlCacheInstance: ReturnType<typeof createCache> | null = null;

function getRtlCache(): ReturnType<typeof createCache> {
  if (!rtlCacheInstance) {
    rtlCacheInstance = createCache({
      key: 'rtl',
      stylisPlugins: [rtlPlugin],
    });
  }

  return rtlCacheInstance;
}

export function Rtl({ children, direction }: RtlProps) {
  useEffect(() => {
    document.dir = direction;
  }, [direction]);

  if (direction === 'rtl') {
    return <CacheProvider value={getRtlCache()}>{children}</CacheProvider>;
  }

  return <>{children}</>;
}
