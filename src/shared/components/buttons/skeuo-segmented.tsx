import './skeuo-segmented.css';

import type { CSSProperties } from 'react';
import type { SkeuoSegmentedProps } from './types';

import React, { useRef, useState, useEffect, forwardRef, useLayoutEffect } from 'react';

import { getNativeCarbonStyle } from 'src/theme/native';

// ----------------------------------------------------------------------
// Geometria #3 (Skeuomorphism): SkeuoSegmented (Trilho Concêntrico R_in = R_out - pad)
// ----------------------------------------------------------------------

const useIsomorphicLayoutEffect = typeof document !== 'undefined' ? useLayoutEffect : useEffect;

const SkeuoSegmentedInner = forwardRef<HTMLDivElement, SkeuoSegmentedProps<string>>(
  function SkeuoSegmented(
    {
      items = [],
      value,
      defaultValue,
      onChange,
      tone = 'emerald',
      variant = 'classic',
      size = 'md',
      orientation = 'horizontal',
      fluid = false,
      semantics = 'filter',
      carbonVariant,
      ariaLabel = 'Seletor segmentado',
      className,
      style,
      ...other
    },
    ref
  ) {
    const firstEnabled = items.find((item) => !item.disabled)?.value;
    const [innerValue, setInnerValue] = useState<string | undefined>(defaultValue ?? firstEnabled);
    const current = value !== undefined ? value : innerValue;
    const index = items.findIndex((item) => item.value === current);

    const rootRef = useRef<HTMLDivElement | null>(null);
    const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const [fluidRect, setFluidRect] = useState<{ x: number; w: number; ready: boolean }>({
      x: 0,
      w: 0,
      ready: false,
    });

    const isTabs = semantics === 'tabs';
    const containerRole = isTabs ? 'tablist' : 'radiogroup';
    const itemRole = isTabs ? 'tab' : 'radio';
    const tabStopValue = index >= 0 ? current : firstEnabled;

    useIsomorphicLayoutEffect(() => {
      if (!fluid || orientation === 'vertical') {
        return undefined;
      }

      const updateThumb = () => {
        const activeNode = itemRefs.current[index];
        const container = rootRef.current;
        if (!activeNode || !container) {
          return;
        }
        const pad = parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
        setFluidRect({
          x: activeNode.offsetLeft - pad,
          w: activeNode.offsetWidth,
          ready: true,
        });
      };

      updateThumb();

      if (typeof ResizeObserver !== 'undefined' && rootRef.current) {
        const observer = new ResizeObserver(updateThumb);
        observer.observe(rootRef.current);
        return () => observer.disconnect();
      }

      if (typeof window !== 'undefined') {
        window.addEventListener('resize', updateThumb);
        return () => window.removeEventListener('resize', updateThumb);
      }

      return undefined;
    }, [fluid, orientation, index, items, size]);

    const setMergedRef = (node: HTMLDivElement | null) => {
      rootRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    };

    const select = (next: string) => {
      if (next === current) {
        return;
      }
      if (value === undefined) {
        setInnerValue(next);
      }
      onChange?.(next);
    };

    const moveFocus = (from: number, step: number) => {
      const total = items.length;
      if (total === 0) {
        return;
      }
      for (let i = 1; i <= total; i += 1) {
        const target = (from + step * i + total * total) % total;
        if (!items[target]?.disabled) {
          itemRefs.current[target]?.focus();
          select(items[target].value);
          return;
        }
      }
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, itemIndex: number) => {
      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          event.preventDefault();
          moveFocus(itemIndex, 1);
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          event.preventDefault();
          moveFocus(itemIndex, -1);
          break;
        case 'Home':
          event.preventDefault();
          moveFocus(-1, 1);
          break;
        case 'End':
          event.preventDefault();
          moveFocus(items.length, -1);
          break;
        default:
          break;
      }
    };

    const thumbCarbonStyle = carbonVariant
      ? getNativeCarbonStyle({
          variant: carbonVariant,
          weaveSize: 5,
          gloss: 0.14,
          scheme: 'dark',
        })
      : undefined;

    const isHorizontalFluid = fluid && orientation === 'horizontal';

    const rootClasses = [
      'devos-skeuo-segmented',
      `devos-skeuo-segmented--tone-${tone}`,
      `devos-skeuo-segmented--size-${size}`,
      variant !== 'classic' ? `devos-skeuo-segmented--variant-${variant}` : '',
      orientation === 'vertical' ? 'devos-skeuo-segmented--vertical' : '',
      isHorizontalFluid ? 'devos-skeuo-segmented--fluid' : '',
      index < 0 ? 'devos-skeuo-segmented--empty' : '',
      className ?? '',
    ]
      .filter(Boolean)
      .join(' ');

    const dynamicStyle = {
      '--skeuo-seg-count': Math.max(items.length, 1),
      '--skeuo-seg-index': Math.max(index, 0),
      ...(isHorizontalFluid
        ? {
            '--skeuo-seg-thumb-x': `${fluidRect.x}px`,
            '--skeuo-seg-thumb-w': `${fluidRect.w}px`,
          }
        : {}),
      ...style,
    } as CSSProperties;

    return (
      <div
        ref={setMergedRef}
        role={containerRole}
        aria-label={ariaLabel}
        aria-orientation={orientation}
        data-component="skeuo-segmented"
        data-zone="root"
        data-variant={variant}
        data-measured={isHorizontalFluid ? String(fluidRect.ready) : undefined}
        className={rootClasses}
        style={dynamicStyle}
        {...other}
      >
        <span
          className="devos-skeuo-segmented__thumb"
          data-zone="thumb"
          aria-hidden="true"
          style={thumbCarbonStyle}
        />

        {items.map((item, itemIndex) => {
          const isSelected = item.value === current;
          const tooltipText = item.tooltip ?? (variant === 'icon-dock' ? item.label : undefined);

          return (
            <button
              key={item.value}
              ref={(node) => {
                itemRefs.current[itemIndex] = node;
              }}
              type="button"
              role={itemRole}
              aria-selected={isTabs ? isSelected : undefined}
              aria-checked={!isTabs ? isSelected : undefined}
              tabIndex={item.value === tabStopValue ? 0 : -1}
              disabled={item.disabled}
              aria-label={variant === 'icon-dock' ? item.label : undefined}
              title={variant !== 'icon-dock' ? item.tooltip : undefined}
              data-tooltip={variant === 'icon-dock' ? tooltipText : undefined}
              className="devos-skeuo-segmented__item"
              onClick={() => select(item.value)}
              onKeyDown={(event) => handleKeyDown(event, itemIndex)}
            >
              {item.icon && <span className="devos-skeuo-segmented__icon">{item.icon}</span>}
              {variant !== 'icon-dock' && <span>{item.label}</span>}
              {variant !== 'icon-dock' && item.badge !== undefined && (
                <span className="devos-skeuo-segmented__badge">{item.badge}</span>
              )}
              {variant !== 'icon-dock' && item.shortcut && (
                <kbd className="devos-skeuo-segmented__kbd">{item.shortcut}</kbd>
              )}
            </button>
          );
        })}
      </div>
    );
  }
);

export const SkeuoSegmented = SkeuoSegmentedInner as <T extends string = string>(
  props: SkeuoSegmentedProps<T> & { ref?: React.Ref<HTMLDivElement> }
) => React.ReactElement | null;

export default SkeuoSegmented;
