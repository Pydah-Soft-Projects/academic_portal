"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/cn";

export type MiniSelectOption = {
  value: string;
  label: string;
};

export function CombineSlotSelect({
  value,
  placeholder,
  options,
  onChange,
  className,
}: {
  value: string;
  placeholder: string;
  options: MiniSelectOption[];
  onChange: (value: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 260,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedLabel = useMemo(() => {
    if (!value) return "";
    return options.find((o) => o.value === value)?.label ?? value.replace(/^__special__:?/, "");
  }, [value, options]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 80);
    return options.filter((o) => o.label.toLowerCase().includes(q)).slice(0, 80);
  }, [options, query]);

  const updatePosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = Math.max(260, rect.width);
    const maxLeft = typeof window !== "undefined" ? window.innerWidth - menuWidth - 12 : rect.left;
    const left = Math.max(12, Math.min(rect.left, maxLeft));
    const spaceBelow = typeof window !== "undefined" ? window.innerHeight - rect.bottom : 300;
    const top = spaceBelow < 220 ? Math.max(12, rect.top - 220) : rect.bottom + 4;
    setCoords({ top, left, width: menuWidth });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        buttonRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleScrollOrResize = () => updatePosition();
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open]);

  return (
    <div className="relative w-full">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setQuery("");
        }}
        className={cn(
          "flex h-6 w-full items-center justify-between gap-1 rounded border border-indigo-200 bg-white px-1.5 text-left text-[10.5px] font-semibold text-navy-900 hover:border-indigo-400 focus:border-indigo-600 focus:outline-none cursor-pointer",
          className,
        )}
        title={selectedLabel || placeholder}
      >
        <span className={cn("truncate", !selectedLabel && "text-slate-400 font-medium")}>
          {selectedLabel || placeholder}
        </span>
        <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 120,
            }}
            className="rounded-lg border border-indigo-300 bg-white p-1.5 shadow-xl space-y-1.5"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search..."
                className="h-7 w-full rounded border border-slate-200 bg-slate-50 pl-6 pr-2 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="max-h-48 overflow-y-auto space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="block w-full rounded px-2 py-1.5 text-left text-xs font-medium text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                {placeholder}
              </button>
              {filtered.length === 0 ? (
                <p className="px-2 py-1.5 text-xs text-slate-400">No matches</p>
              ) : (
                filtered.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={cn(
                      "block w-full truncate rounded px-2 py-1.5 text-left text-xs transition cursor-pointer",
                      opt.value === value
                        ? "bg-indigo-600 font-semibold text-white"
                        : "text-slate-800 hover:bg-indigo-50",
                    )}
                    title={opt.label}
                  >
                    {opt.label}
                  </button>
                ))
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
