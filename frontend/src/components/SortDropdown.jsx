import { useEffect, useRef, useState } from "react";

export default function SortDropdown({ value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const optionRefs = useRef([]);
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selected = options[selectedIndex] || options[0];

  useEffect(() => {
    if (!open) return undefined;
    optionRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const openAt = (index) => {
    setActiveIndex(Math.min(Math.max(index, 0), options.length - 1));
    setOpen(true);
  };

  const choose = (next) => {
    onChange(next);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onOptionKeyDown = (event, index) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index - 1 + options.length) % options.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(options[index].value);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-slate-500">Sort by</span>
      <div ref={rootRef} className="relative">
        <button
          ref={buttonRef}
          type="button"
          aria-label={`Sort by ${selected.label}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? "sort-listbox" : undefined}
          onClick={() => (open ? setOpen(false) : openAt(selectedIndex))}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              openAt(selectedIndex);
            }
          }}
          className="flex h-11 min-w-[180px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
        >
          <span>{selected.label}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-4 w-4 text-slate-400 transition ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {open && (
          <div id="sort-listbox" role="listbox" aria-label="Sort products" className="absolute right-0 top-full z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
            {options.map((option, index) => {
              const active = option.value === selected.value;
              return (
                <button
                  key={option.value}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={active}
                  onClick={() => choose(option.value)}
                  onKeyDown={(event) => onOptionKeyDown(event, index)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${active ? "bg-brand/5 font-semibold text-brand" : "text-slate-600 hover:bg-slate-50"} ${index === activeIndex ? "ring-2 ring-brand/30" : ""}`}
                >
                  <span>{option.label}</span>
                  {active && <span aria-hidden="true">✓</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
