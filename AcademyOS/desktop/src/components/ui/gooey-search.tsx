// Adapted from VengeanceUI GooeySearch.
// https://github.com/Ashutoshx7/VengeanceUI/blob/main/public/r/gooey-search.json
import { useId, type ComponentPropsWithRef, type ComponentPropsWithoutRef } from 'react';
import './gooey-search.css';

function SearchIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 15 15" width="15" height="15" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M10 6.5C10 8.433 8.433 10 6.5 10C4.567 10 3 8.433 3 6.5C3 4.567 4.567 3 6.5 3C8.433 3 10 4.567 10 6.5ZM9.30884 10.0159C8.53901 10.6318 7.56251 11 6.5 11C4.01472 11 2 8.98528 2 6.5C2 4.01472 4.01472 2 6.5 2C8.98528 2 11 4.01472 11 6.5C11 7.56251 10.6318 8.53901 10.0159 9.30884L12.8536 12.1464C13.0488 12.3417 13.0488 12.6583 12.8536 12.8536C12.6583 13.0488 12.3417 13.0488 12.1464 12.8536L9.30884 10.0159Z"
      />
    </svg>
  );
}

export function GooeySearch({ className = '', type = 'text', placeholder, ref, ...props }: ComponentPropsWithRef<'input'>) {
  const filterId = `gooey-search-${useId().replace(/[^\w-]/g, '')}`;

  return (
    <label className={`gooey-search ${className}`} data-search-control="field" data-input-frame>
      <svg className="gooey-search__defs" aria-hidden="true" width="0" height="0">
        <defs>
          <filter id={filterId} x="-20%" width="140%" y="-50%" height="200%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
            <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -15" result="goo" />
            <feMerge>
              <feMergeNode in="goo" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      </svg>
      <span className="gooey-search__surface" style={{ filter: `url(#${filterId})` }} aria-hidden="true" />
      <input
        role="searchbox"
        aria-keyshortcuts="/"
        {...props}
        ref={ref}
        className="gooey-search__input"
        type={type}
        placeholder={placeholder ?? 'Search…'}
        data-search-field
      />
      <SearchIcon className="gooey-search__icon" />
    </label>
  );
}

export function SearchTrigger({ className = '', children, type = 'button', commandKey = false, ...props }: ComponentPropsWithoutRef<'button'> & { commandKey?: boolean }) {
  return (
    <button {...props} type={type} className={`gooey-search ${className}`} data-search-control="trigger" aria-keyshortcuts={commandKey ? 'Control+K Meta+K /' : '/'}>
      <SearchIcon className="gooey-search__icon" />
      <span className="gooey-search__text">{children}</span>
      <kbd className="gooey-search__key" aria-hidden="true">{commandKey ? 'Ctrl / ⌘ K' : '/'}</kbd>
    </button>
  );
}
